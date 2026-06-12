# User LoC

This succinct web app provides the possibility to view the number of lines of code a user has on their public GitHub/GitLab account.

Try it out [live](https://therealprohacker.github.io/UserLoC/).

## Private repositories (GitHub)

Paste a GitHub personal access token (with `repo` scope) into the optional
token field to include your private repositories. The token is kept in
`sessionStorage` only — it is never persisted and never sent anywhere except
GitHub's own API.

Caveat: the LoC service (codetabs) cannot access private repos, so those are
counted via GitHub's per-repo language **byte** stats instead — the numbers
are slightly different from the line counts of public repos. A token also
raises the GitHub API rate limits (search: 10 → 30 requests/min; the
per-repo language lookups: 60 → 5000 requests/hour).

# Contributing

If you find an error or have a feature suggestion, let me know via GitHub issues. Also, you can always make a pull request. 

# Acknowledgements

[Quill Pen icon](https://icons8.com/icon/hGBTBdUownyO/quill-pen) by Icons8
LoC API and inspiration by [codetabs.com](https://codetabs.com/count-loc/count-loc-online.html)
LoC counter [scc](https://github.com/boyter/scc) by [Ben Boyter](https://github.com/boyter)
