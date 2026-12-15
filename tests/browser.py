"""Offline browser checks. The WebSocket is a protocol fixture, not a user's system."""

import math
import os
from datetime import UTC, datetime, timedelta
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
start = datetime(2026, 1, 1, tzinfo=UTC)
rows = [
    {
        "start": (start + timedelta(hours=i)).isoformat(),
        "mean": 1000 + math.sin(i * 0.2),
    }
    for i in range(320)
]
with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path=os.getenv("CHROMIUM") or None, args=["--no-sandbox"]
    )
    p = b.new_page(viewport={"width": 1370, "height": 960})
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on(
        "console",
        lambda msg: print(msg.type, msg.text[:200]) if msg.type == "error" else None,
    )
    p.set_default_timeout(6000)
    p.goto((root / "docs/index.html").as_uri())
    p.wait_for_selector("#weather h1")
    assert p.locator(".hourly>div").count() == 12
    p.evaluate("document.fonts.ready")
    p.wait_for_timeout(750)
    p.screenshot(path="/tmp/pplarge.png", full_page=True)
    for hour in (1, 2, 0):
        p.locator(f"[data-horizon='{hour}']").click()
        assert (
            p.locator(f"[data-horizon='{hour}']").get_attribute("aria-pressed")
            == "true"
        )
    p.click("#viewModels")
    p.wait_for_selector("#rows .rank")
    assert "717 decisions" in p.inner_text("#basis")
    print(p.locator("#stats").inner_text())
    p.screenshot(path="/tmp/ppmodels.png", full_page=True)
    p.click("#viewForecast")
    p.set_viewport_size({"width": 390, "height": 844})
    p.wait_for_timeout(180)
    p.screenshot(path="/tmp/ppsmall.png", full_page=True)
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    p.click("#viewModels")
    p.locator("#rows .rank").first.click()
    assert p.locator("#legend .off").count() == 4
    p.click("#reset")
    p.select_option("#metric", "v")
    p.click("[data-days='7']")
    assert "165 decisions" in p.inner_text("#basis")
    with p.expect_download() as dl:
        p.click("#export")
    assert len(dl.value.path().read_text().splitlines()) == 169
    p.click("#import")
    lines = (
        ["entity_id,state,last_changed"]
        + [f"sensor.barometer,{r['mean']},{r['start']}" for r in rows]
        + ["sensor.other,15,2026-01-01T00:00:00Z"]
    )
    p.set_input_files(
        "#file",
        {
            "name": "history.csv",
            "mimeType": "text/csv",
            "buffer": ("\n".join(lines)).encode(),
        },
    )
    p.click("#analyze")
    p.wait_for_selector("#entity")
    p.select_option("#entity", "sensor.barometer")
    p.click("#analyze")
    p.wait_for_selector("#modal", state="hidden")
    assert p.inner_text("#sensor") == "sensor.barometer"
    assert p.locator(".hourly").count() == 0
    assert p.locator("#weather h1").is_visible()
    p.evaluate(
        """rows=>{
 window.WebSocket=class FakeSocket{
 constructor(url){window.lastAddress=url.href;this.response({type:'auth_required'})}
 response(data){setTimeout(()=>this.onmessage({data:JSON.stringify(data)}),10)}
 send(msg){const q=JSON.parse(msg);
 if(q.type==='auth')this.response({type:'auth_ok'})
 else if(q.service==='get_statistics'&&q.return_response&&q.service_data.statistic_ids[0]==='sensor.desk')this.response({id:1,type:'result',success:true,result:{response:{statistics:{'sensor.desk':rows}}}})}
 close(){window.closedSocket=true}
 }
 }""",
        rows,
    )
    p.on("dialog", lambda d: d.accept())
    p.click("#connect")
    p.fill("#haentity", "sensor.desk")
    p.fill("#url", "https://ha.example.test")
    p.fill("#token", "simulated")
    p.click("#read")
    p.wait_for_selector("#modal", state="hidden")
    assert p.inner_text("#sensor") == "sensor.desk"
    assert not p.input_value("#token")
    assert p.evaluate(
        "window.closedSocket && window.lastAddress==='wss://ha.example.test/api/websocket'"
    )
    p.add_script_tag(path=str(root / "custom_components/pressurepilot/card.js"))
    p.evaluate("""()=>{
 const card=document.createElement('pressure-pilot')
 document.body.prepend(card);card.setConfig({weather:'weather.demo'})
 card.hass={callWS:async()=>({response:{"weather.demo":{forecast:[{datetime:new Date(Date.now()+3600000).toISOString(),condition:"cloudy",temperature:60}]}}}),states:{'weather.demo':{attributes:{temperature_unit:'°F'}},'sensor.pilot':{state:'Analog',attributes:{pressure_pilot:{weather:data.at(-1).weather,source:'sensor.room',models,pressure:data.at(-1).v,hour:Math.floor(Date.now()/3600000),minute:0,predictions:[0,1,2,3,4],scores:[.5,.4,.3,.2,.1],matched:150,live:90,leader:4,forecast:4,trend:data.slice(-30).map(r=>r.scores)}}}}}
 }""")
    p.wait_for_selector("pressure-pilot .hourly")
    p.locator("pressure-pilot").screenshot(
        path="/tmp/ppcard.png", animations="disabled"
    )
    p.locator("pressure-pilot #toggle").click()
    assert p.locator("pressure-pilot button[data-id]").count() == 5
    p.locator("pressure-pilot button[data-id]").first.click()
    assert not errors, errors
    print("Browser checks passed")
    b.close()
