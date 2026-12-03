# Still Unnamed

How many human protein-coding genes were known only by a placeholder symbol
(C1orf112, FAM53B, KIAA0100) each year since 1986, rebuilt from the
[HGNC](https://www.genenames.org/) gene-name database and checked against HGNC's
own published counts. Look up any gene's naming history, and see the 26 genes
renamed because spreadsheets kept turning them into dates. For each gene still
unnamed, how many papers mention its symbol in a title or abstract
([Europe PMC](https://europepmc.org/)): a rough guide to which are already being studied.

    ./fetch.sh && python3 build.py   # refresh data
    python3 fetch_papers.py          # refresh the paper counts (~30 min; then build.py again)
    python3 test/test.py             # tests (and --plant for the negative controls)
