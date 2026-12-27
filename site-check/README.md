# THE WKLY mobile audit

Read public pages from the published website sitemap in a logged-out Chrome context.
Include details modified on or after 2026-12-01 and undated landing or collection
pages. A sitemap update date can differ from the article publication date. The
inventory job freezes one snapshot for the entire run.

A pull request uses a seven-screen sample. Merging changes in this directory
starts a full pass. The six sequential parts keep only one page active at a time.
The scheduled run at 03:17 KST checks the main pages, undated collections and
new, changed or previously failing articles. Successful checks are reused when
the matching cache is available. A cache miss increases coverage. Use the full
workflow input after a site-wide layout release. A rate limit triggers backoff
and a partial result if it persists. Never substitute another origin.

The final job shows the measured mobile and PC counts and the number of
unchanged pages skipped. Download the report for per-page checks. Only public
URLs and aggregate measurements are stored. No page HTML, cookies, typed
content or authentication is included. Reports distinguish errors requiring
confirmation from layout candidates. The global footer is flagged on the home
page to keep article counts useful. Each public page must include one nonempty style and one nonempty script
for the revision in scope.mjs. The report flags missing or duplicated tags as
mobile-release and mobile-only controls on PC as desktop-controls. A daily
check only reuses successes for this revision. After a new release, change
the revision and rerun all pages. The patch count measures tag presence.
See interaction results for the individual checks.
No contact form is sent. No changes are made to the website.

For a local smoke test, install Chrome and Node 22, run npm ci, python3 plan.py,
node --test test.mjs, then PART=0 MODE=sample node run.mjs.
