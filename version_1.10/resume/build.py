"""
Renders resume.html to a PDF with Chrome, the same way the browser prints it.

    python build.py                 -> farhanzaman_resume.pdf next to this file
    python build.py path/to/out.pdf -> somewhere else

Needs Playwright (pip install playwright) and Google Chrome. The headings'
font (EB Garamond) comes from Google Fonts, so it needs a connection.
"""

import pathlib
import sys

from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / 'farhanzaman_resume.pdf'

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome')
    page = browser.new_page()
    page.goto((HERE / 'resume.html').as_uri(), wait_until='networkidle')
    page.evaluate('document.fonts.ready')
    page.pdf(path=str(OUT), format='A4', print_background=True, prefer_css_page_size=True, tagged=True)
    browser.close()

print(OUT)
