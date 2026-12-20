# /// script
# requires-python = ">=3.11"
# dependencies = ["playwright==1.64.1"]
# ///
"""Record a before/after proof video in one Chromium session, swapping code between passes.

Run: PROOF_REPO=<repo root> PROOF_WORK=/tmp/<slug> PROOF_SLUG=<slug> uv run record.py
Then, in the foreground: bash /tmp/<slug>/wait_for_login.sh
"""

import os
import shutil
import subprocess
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import Page, sync_playwright

WORK = Path(os.environ["PROOF_WORK"])
SLUG = os.environ["PROOF_SLUG"]
STAMP = time.strftime("%Y%m%d-%H%M%S")
OUT = WORK / f"recording-{STAMP}"
STATE = WORK / "state"
PROFILE = WORK / "profile"
HEADLESS = os.environ.get("PROOF_HEADLESS") == "1"
LABELS = {"before": "BEFORE (base)", "after": "AFTER (this PR)"}
VIEWPORT = {"width": 1280, "height": 800}
LOGIN_WAIT_S = 600
STEP_WAIT_S = 120


@dataclass(frozen=True)
class Scenario:
    name: str
    url: str
    expect: str
    phases: tuple[str, ...] = ("before", "after")
    signed_out: bool = False
    setup: Callable[[], None] | None = None
    teardown: Callable[[], None] | None = None


# ── EDIT: everything in this block is app-specific ─────────────────────────────

BASE = "http://localhost:3000"

# Clicked whenever it is visible on BASE, to start the SSO redirect. None if the app redirects itself.
SIGN_IN_BUTTON: tuple[str, str] | None = ("button", "Sign in with Okta SSO")

# True in the page once the app holds a session. Runs inside each tab, so it must not depend on page.url.
SIGNED_IN_JS = (
    f"() => location.origin === '{BASE}' && !!localStorage.getItem('okta-token-storage')"
)

# Drops the app's session but keeps the SSO session, so the next visit goes through SSO unattended.
SIGN_OUT_JS = "() => { localStorage.clear(); sessionStorage.clear() }"

# Cookies cleared before every step, as (name, domain). Always scope by domain.
RESET_COOKIES: list[tuple[str, str]] = []

# Page opened first to trigger the login.
START_URL = f"{BASE}/"


def landed(page: Page) -> tuple[str, str] | None:
    """Return (outcome, detail) once the page has settled on a result, otherwise None.

    `outcome` is compared with Scenario.expect. `detail` goes into results.txt and the caption.
    Example for the echo stand-in: report whether it rendered top-level or in an iframe.
    """
    top = page.get_by_text("upstream saw")
    if top.count():
        return "standalone", top.first.inner_text()
    framed = page.frame_locator("iframe").get_by_text("upstream saw")
    try:
        return "iframe", framed.first.inner_text(timeout=1_000)
    except PlaywrightError:
        return None


SCENARIOS: list[Scenario] = [
    Scenario(name="link, signed in", url=f"{BASE}/some/deep/link?view=x", expect="standalone"),
    Scenario(
        name="link, through SSO login",
        url=f"{BASE}/some/deep/link?view=x",
        expect="standalone",
        signed_out=True,
    ),
]

# ── end EDIT ───────────────────────────────────────────────────────────────────

URL_BAR_JS = """
(() => {
  if (window.top !== window) return;
  setInterval(() => {
    if (!document.body) return;
    let el = document.getElementById('proof-url');
    if (!el) {
      el = document.createElement('div');
      el.id = 'proof-url';
      el.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;'
        + 'background:rgba(17,17,17,.92);color:#7dd3fc;font:13px ui-monospace,monospace;'
        + 'padding:6px 12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      document.body.appendChild(el);
    }
    el.textContent = 'URL  ' + location.href;
  }, 100);
})();
"""

BANNER_JS = """(text) => {
  let el = document.getElementById('proof-banner');
  if (!el) {
    el = document.createElement('div');
    el.id = 'proof-banner';
    el.style.cssText = 'position:fixed;bottom:12px;left:12px;z-index:2147483647;'
      + 'background:#111;color:#fff;font:600 15px system-ui;padding:10px 14px;'
      + 'border-radius:8px;max-width:80vw;box-shadow:0 2px 10px rgba(0,0,0,.4)';
    document.body.appendChild(el);
  }
  el.textContent = text;
}"""


def set_state(name: str) -> None:
    STATE.mkdir(parents=True, exist_ok=True)
    for old in STATE.iterdir():
        old.unlink()
    (STATE / name).write_text(time.strftime("%H:%M:%S"))
    print(f"state: {name}", flush=True)


def evaluate_settled(page: Page, script: str, arg: object = None) -> object:
    """Run page JS, retrying while client-side redirects replace the document."""
    for _ in range(20):
        try:
            return page.evaluate(script, arg)
        except PlaywrightError as err:
            if "Execution context was destroyed" not in str(err):
                raise
            time.sleep(0.5)
    raise TimeoutError(f"page never settled; last url {page.url}")


def banner(page: Page, text: str) -> None:
    evaluate_settled(page, BANNER_JS, text)


def click_sign_in(page: Page) -> None:
    if SIGN_IN_BUTTON is None or not page.url.startswith(BASE):
        return
    button = page.get_by_role(SIGN_IN_BUTTON[0], name=SIGN_IN_BUTTON[1])
    if button.is_visible():
        button.click(timeout=5_000)


def is_signed_in(tab: Page) -> bool:
    try:
        tab.wait_for_function(SIGNED_IN_JS, timeout=1_500)
    except PlaywrightError:
        return False
    return True


def sign_in(page: Page) -> None:
    """Force one real SSO login so the browser holds an SSO session for later signed-out steps."""
    page.goto(START_URL)
    evaluate_settled(page, SIGN_OUT_JS)
    page.goto(START_URL)
    banner(page, "Sign in in THIS window (one time). The recording continues on its own.")
    page.bring_to_front()
    subprocess.run(["osascript", "-e", 'tell application "Chromium" to activate'], check=False)
    set_state("login-required")
    deadline = time.time() + LOGIN_WAIT_S
    last_log = 0.0
    while time.time() < deadline:
        if time.time() - last_log > 5:
            print(f"waiting for login: {page.url[:110]}", flush=True)
            last_log = time.time()
        click_sign_in(page)
        # SSO helpers can finish in a new tab, leaving this one on the identity provider.
        if any(is_signed_in(tab) for tab in page.context.pages):
            for tab in page.context.pages:
                if tab is not page:
                    tab.close()
            page.goto(START_URL)
            set_state("signed-in")
            return
        time.sleep(1)
    raise TimeoutError(f"never signed in; last url {page.url}")


def wait_for_outcome(page: Page) -> tuple[str, str]:
    deadline = time.time() + STEP_WAIT_S
    last_log = 0.0
    while time.time() < deadline:
        if time.time() - last_log > 5:
            print(f"waiting: {page.url[:110]}", flush=True)
            last_log = time.time()
        click_sign_in(page)
        if result := landed(page):
            return result
        time.sleep(0.5)
    page.screenshot(path=OUT / "stuck.png")
    raise TimeoutError(f"no outcome; last url {page.url}")


def reset_cookies(page: Page) -> None:
    for name, domain in RESET_COOKIES:
        page.context.clear_cookies(name=name, domain=domain)


def run_step(page: Page, results: list[str], phase: str, scenario: Scenario) -> None:
    label = f"{LABELS[phase]} · {scenario.name}"
    print(f"step: {phase}: {scenario.name}", flush=True)
    page.bring_to_front()
    reset_cookies(page)
    if scenario.signed_out:
        evaluate_settled(page, SIGN_OUT_JS)
    if scenario.setup:
        scenario.setup()
    try:
        banner(page, f"{label}: opening {scenario.url.removeprefix(BASE)}")
        time.sleep(2.5)
        page.goto(scenario.url)
        print("goto returned", flush=True)
        outcome, detail = wait_for_outcome(page)
        print(f"outcome: {outcome} | {detail}", flush=True)
        ok = outcome == scenario.expect
        results.append(f"{'PASS' if ok else 'FAIL'} {phase}: {scenario.name}: {outcome} | {page.url} | {detail}")
        banner(page, f"{label}: {'✅' if ok else '❌'} {outcome}")
        shot = f"{len(results):02d}-{phase}-{scenario.name}".replace(" ", "-").replace(",", "")
        page.screenshot(path=OUT / f"{shot}.png")
        time.sleep(3.5)
    finally:
        if scenario.teardown:
            scenario.teardown()


def swap(phase: str) -> None:
    out = subprocess.run(["bash", str(WORK / "swap.sh"), phase], check=True, capture_output=True, text=True)
    print(out.stdout.strip(), flush=True)


def run(page: Page, results: list[str]) -> None:
    swap("after")
    sign_in(page)
    for phase in ("before", "after"):
        swap(phase)
        banner(page, f"{LABELS[phase]}: code swapped in")
        time.sleep(2)
        for scenario in SCENARIOS:
            if phase in scenario.phases:
                run_step(page, results, phase, scenario)


def main() -> None:
    shutil.rmtree(WORK / "after-src", ignore_errors=True)
    OUT.mkdir(parents=True, exist_ok=True)
    results: list[str] = []
    with sync_playwright() as pw:
        context = pw.chromium.launch_persistent_context(
            str(PROFILE), headless=HEADLESS, slow_mo=150, viewport=VIEWPORT,
            record_video_dir=str(OUT), record_video_size=VIEWPORT,
        )
        context.add_init_script(URL_BAR_JS)
        page = context.pages[0] if context.pages else context.new_page()
        video = page.video
        try:
            run(page, results)
        except Exception as err:  # noqa: BLE001 - any failure must still restore the code below
            results.append(f"FAIL {type(err).__name__}: {err}")
            set_state("failed")
        finally:
            context.close()
            swap("stop")
        if video:
            final = OUT / f"{SLUG}-before-after.webm"
            Path(video.path()).rename(final)
            results.append(f"video: {final}")

    (OUT / "results.txt").write_text("\n".join(results) + "\n")
    if not (STATE / "failed").exists():
        set_state("done")
    print("\n".join(results))


if __name__ == "__main__":
    main()
