# Gala Coach Sheets

A browser tool that turns a gala accepted-entries PDF into printable A4 recording sheets for a swimming coach.

Coaches can open the [Gala Coach Sheet Generator](https://asushinski9-netizen.github.io/gala-coach-sheets/) in their browser.

For local development, install Node.js with npm, run `npm start` from the repository root, then open http://localhost:8080. The local server has no package dependencies.

To try the generator with synthetic data, open **Offline option**, load the built-in sample, then download and process the [synthetic entries PDF](https://asushinski9-netizen.github.io/gala-coach-sheets/demo/synthetic_entries.pdf). Review the matches and select **Preview sheets** to print on A4.

The four regression suites run on pushes and pull requests. See the [project handover](HANDOVER.md) for the baseline and maintenance steps, and the [history endpoint guide](apps_script/gala_history/README.md) for Apps Script setup.

All sample and test data is made up. Never commit real swimmer data or entry PDFs.
