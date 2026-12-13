name: Ogimet günlük ham veri

on:
  schedule:
    - cron: "40 6 * * *"   # 06:40 UTC = 09:40 Türkiye (dünün verisi tamamlanmış olsun)
  workflow_dispatch:

permissions:
  contents: write

jobs:
  arsivle:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - name: Ham SYNOP verisini indir
        env:
          OGIMET_BLOCK: ${{ vars.OGIMET_BLOCK }}
        run: node scripts/ogimet.js
      - name: Sonucu depoya kaydet
        run: |
          git config user.name "dogruluk-bot"
          git config user.email "dogruluk-bot@users.noreply.github.com"
          git add results/ogimet
          if git diff --cached --quiet; then
            echo "Değişiklik yok"
          else
            git commit -m "Ogimet ham veri $(date -u +%Y-%m-%d)"
            git push
          fi
