# Mateo

Mateo is a static search homepage. Searches redirect to Google, while the theme, search history, suggestions, and quick links run in the browser.

## Publish with GitHub Pages

1. Install Git for Windows if it is not already installed.
2. Create a public repository on GitHub.
3. Open PowerShell in this project folder and run:

   ```powershell
   git init -b main
   git add index.html index.css index.js README.md .github/workflows/pages.yml
   git commit -m "Add Mateo"
   git remote add origin https://github.com/YOUR-USERNAME/mateo.git
   git push -u origin main
   ```

4. On GitHub, open the repository Settings, then Pages, and select GitHub Actions.
5. Future pushes to `main` automatically redeploy the site.
