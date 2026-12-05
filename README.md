# Still Unnamed

How many human protein-coding genes were known only by a placeholder symbol
(C1orf112, FAM53B, KIAA0100) each year since 1986, rebuilt from the
[HGNC](https://www.genenames.org/) gene-name database and checked against HGNC's
own published counts. Look up any gene's naming history, and see the 26 genes
renamed because spreadsheets kept turning them into dates. For each gene still
unnamed, how many papers mention its symbol in a title or abstract
([Europe PMC](https://europepmc.org/)): a rough guide to which are already being studied. And whether being written about
has meant being named next: it has not. Of the 541 genes that were placeholders on
1 January 2021, 39% of those no paper had mentioned have been named since, against 23%
of those 20 or more papers had (`predict.py`: fixed cohorts, papers counted before each).

    ./fetch.sh && python3 build.py   # refresh data
    python3 fetch_papers.py          # refresh the paper counts (~30 min; then build.py again)
    python3 predict.py               # pre-cohort paper counts for 2018 and 2021 (~20 min, cached)
    python3 test/test.py             # tests (and --plant for the negative controls)
