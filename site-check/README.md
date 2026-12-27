# Public mobile release check

This branch runs only on manual dispatch. It checks the two published sitemaps, including older posts and translations, serially in Google Chrome. One worker visits a page at a time and backs off on rate limits. No form is submitted. The final artifact reports URL-level results, incomplete batches, missing releases, and interaction failures. The default branch and its daily schedule are unchanged.
