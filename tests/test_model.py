"""Behavioral checks for the local model. All readings are synthetic."""

import math
import unittest

from standalone.competition import leaderboard, replay
from standalone.model import features, predict, pressure, record, summarize, wet


def station(n=300, shift=0):
    return {
        i: {"p": 1000 + shift + 2 * math.sin(i * math.pi / 12), "wet": i % 36 == 0}
        for i in range(n)
    }


class ForecastTests(unittest.TestCase):
    def test_units(self):
        for number, unit in [
            (100000, "Pa"),
            (100, "kPa"),
            (1000, "hPa"),
            (1000, "mbar"),
            (1, "bar"),
        ]:
            self.assertEqual(pressure(number, unit), 1000)
        self.assertAlmostEqual(pressure("29.92", "inHg"), 1013.2, places=1)
        for x in (None, "unavailable", "NaN", "inf", -1, 2000):
            self.assertIsNone(pressure(x, "hPa"))
        self.assertIsNone(pressure(1000, "°C"))

    def test_altitude_offset(self):
        self.assertEqual(predict(station(), 299), predict(station(300, -90), 299))

    def test_causal(self):
        self.assertEqual(predict(station(500), 299), predict(station(), 299))

    def test_missing(self):
        rows = station()
        rows.pop(297)
        self.assertIsNone(features(rows, 299))
        self.assertNotIn("forecast", predict(rows, 299))
        self.assertIsNone(wet(rows, 296))
        self.assertFalse(wet(rows, 290))
        self.assertTrue(wet(rows, 287))

    def test_no_fabricated_labels(self):
        rows = station()
        for row in rows.values():
            row["wet"] = None
        self.assertNotIn("rain", predict(rows, 299))
        for row in rows.values():
            row["wet"] = False
        self.assertNotIn("rain", predict(rows, 299))

    def test_warmup(self):
        self.assertNotIn("forecast", predict(station(80), 79))
        self.assertIn("forecast", predict(station(81), 80))
        self.assertNotIn("rain", predict(station(81), 80))

    def test_verification_and_restart(self):
        rows = station()
        result = record(rows, 300, 1000, False)
        self.assertIn("rain", result)
        self.assertEqual(result["verified"], 0)
        self.assertEqual(record(rows, 300, 950, True), result)
        record(rows, 301, 1001, False)
        record(rows, 302, 1000, True)
        end = record(rows, 303, 999, False)
        self.assertEqual(end["verified"], 1)
        self.assertEqual(end["flat_mae"], 1)
        self.assertEqual(end["mae"], round(abs(-1 - result["forecast"]), 3))
        self.assertEqual(end["brier"], round((1 - result["rain"] / 100) ** 2, 4))
        self.assertEqual(summarize(rows, 303 + 750)["verified"], 0)

    def test_history_limit(self):
        rows = station(4400)
        record(rows, 4400, 1000, False)
        self.assertEqual(min(rows), 80)

    def test_compete(self):
        rows = station(600)
        replay(rows)
        scores, n, live, leader = leaderboard(rows, 599)
        self.assertEqual(n, 168)
        self.assertEqual(live, 0)
        self.assertEqual(scores[leader], 0)
        self.assertEqual(leader, 3)
        self.assertIsNone(rows[129]["race"]["leader"])
        self.assertEqual(rows[130]["race"]["leader"], 3)
        partial = station(300)
        replay(partial)
        self.assertEqual(partial[299]["race"], rows[299]["race"])
        result = record(rows, 600, 1000, False)
        self.assertEqual(result["leader"], "Daily cycle")
        self.assertEqual(result["verified"], 0)
        self.assertEqual(result["forecast"], 1.414)

    def test_live_selection_changes(self):
        rows = {}
        for t in range(220):
            result = record(rows, t, 1000 + 0.04 * t, None)
        self.assertEqual(result["leader"], "Linear fit")
        self.assertEqual(result["forecast"], 0.12)
        self.assertEqual(result["live_count"], result["matched"])
        for t in range(220, 450):
            result = record(rows, t, 1009, None)
        self.assertEqual(result["leader"], "Persistence")
        self.assertEqual(result["forecast"], 0)
        self.assertEqual(result["matched"], 168)
        self.assertEqual(result["live_count"], 168)

    def test_migrate_issued_without_overwriting(self):
        rows = station(180)
        rows[150]["issued"] = {"forecast": 123.4}
        replay(rows)
        self.assertEqual(rows[150]["issued"]["forecast"], 123.4)
        self.assertFalse(rows[150]["race"]["live"])
        self.assertEqual(leaderboard(rows, 179)[2], 0)

    def test_daily_cycle(self):
        rows = station(60 * 24 + 1)
        result = predict(rows, 60 * 24)
        self.assertEqual(result["forecast"], 1.414)
