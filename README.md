# Gala Coach Sheets

A browser tool that turns a gala accepted-entries PDF into printable A4 recording sheets for a swimming coach.

For a local session on Windows, run `start.bat` and open http://localhost:8080. With Node installed, you can also run `npm start`.

To try the generator with synthetic data, open **Offline option**, load the built-in sample, then process `demo/synthetic_entries.pdf`. Review the matches and select **Preview sheets** to print on A4.

The four regression suites run on pushes and pull requests. Project state, rules and publishing steps are in `HANDOVER.md`. The history endpoint is described in `apps_script/gala_history/README.md`.

All sample and test data is made up. Never commit real swimmer data or entry PDFs.
