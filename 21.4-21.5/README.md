# One Café, Clustered

An interactive companion to Kevin P. Murphy's *Probabilistic Machine Learning: An Introduction*, §21.4–21.5 (clustering with mixture models, and spectral clustering). One running example, a café's unlabelled loyalty-card data, is followed through the whole clustering process.

Published at https://preston-walker.github.io/CS_473/21.4-21.5/

1. **The setup**: when clustering is (and isn't) the right tool, which method fits which data, and the six-step pipeline the page follows.
2. **The model** (§21.4.1): the Gaussian mixture as a generative story, plus responsibilities. Generate customers from hidden types.
3. **EM by hand**: ten customers, K = 2, stepped iteration by iteration with the full E-step table, M-step arithmetic, log-likelihood curve, and one ambiguous customer's responsibility worked out by hand.
4. **The full café** (§21.4.1.1): EM on 200 customers with interpretation and soft assignment of new customers (click to add); K-means as the σ → 0 limit of EM, with a slider.
5. **Pitfalls** (§21.4.1.2): label switching and local optima across six random restarts.
6. **How many groups?** (§21.4.1.3): BIC for K = 1…7, computed live.
7. **Baskets** (§21.4.2): a mixture of Bernoullis on twelve binary order histories, stepped through EM.
8. **Spectral clustering** (§21.5): normalised cuts, the graph Laplacian on a six-node example with a bridge-weight slider, then GMM vs. spectral on curved delivery streets (σ, kNN graph, embedding, eigengap).
9. **Recap**: method comparison table, summary card, and self-check questions.

Everything runs in plain JavaScript with no dependencies. Files: `index.html`, `style.css`, `cluster.js` (GMM-EM, K-means, BIC, Bernoulli mixtures, Jacobi eigensolver, spectral clustering, seeded data generators), `app.js` (demos). Open `index.html` directly or run `python -m http.server` in this folder.
