# Grouping Without Labels

An interactive companion to Kevin P. Murphy's *Probabilistic Machine Learning: An Introduction*, §21.1–21.2 (clustering and hierarchical agglomerative clustering). It is a simple overview of why we cluster, how HAC works, and a worked example to read alongside the textbook.

Published at https://preston-walker.github.io/CS_473/21.1-21.2/

1. **Why cluster?** Exploring, summarising, and preparing data; similarity-based vs. feature-based input.
2. **Judging a clustering** (§21.1.1): purity, Rand index and normalised mutual information, worked out on the book's 17-point example. Click symbols to move them between clusters and watch the scores change.
3. **The algorithm** (§21.2.1): HAC in four steps; single, complete and average linkage and how they compare.
4. **Worked example**: five points on a line, stepped merge by merge with the distance matrix, linkage update arithmetic and a growing dendrogram, for each linkage.
5. **Try it**: four datasets (blobs, two moons, bridge, uneven), any linkage, cut to K clusters, with Rand/NMI against the hidden groups. Click to add points.
6. **Self-check** questions, a recap card, and strengths/limits.

Everything runs in plain JavaScript with no dependencies. Files: `index.html`, `style.css`, `hac.js` (HAC with Lance–Williams updates, tree cutting, dendrogram layout, metrics, seeded data generators), `app.js` (demos). Open `index.html` directly or run `python -m http.server` in this folder.
