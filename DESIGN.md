# Pressure Pilot

The Forecast and Models views share the regional field guide palette. Sand (#faf9f3) is the page ground. Fir (#163d35) anchors type and selections. A teal line shows recorded pressure, and a dashed rust segment ends at the projected pressure. The skyline shifts to slate for unsettled conditions. It illustrates an interpretation and carries no live observations.

Fraunces is reserved for the product name, outlook and section headings. DM Sans carries controls, labels and tabular readings. The Latin variable fonts ship offline with their SIL Open Font License files in web/fonts. The landscape, barometer graphics and weather icons are original inline vectors. The masthead remains compact. Provider readings and pressure estimates occupy separate regions. Models retains hourly diagnostics and historical comparisons.

The forecast adapts to container width, including narrow dashboard cards. At 710 pixels the illustration moves beneath the text. Small screens use a half-day pressure trace. The hourly strip scrolls horizontally. Text controls retain visible keyboard focus. Reduced-motion mode suppresses the landscape reveal.

Edit the shared view in web/forecast.js and web/forecast.css. The site uses web/page.html, app.js, io.js, style.css and the engine.js worker. The Home Assistant card source is web/card.js. Run python build.py to rebuild both outputs.

The README screenshot was captured from the bundled browser demonstration. The original brand icon is a raster export of icon.svg.
