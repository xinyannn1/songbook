# 我的歌本（電子歌本 PWA）

第一階段 MVP：曲庫、標籤、注音首字／拼音縮寫／歌詞搜尋、MV 與伴奏連結、YouTube 標題自動帶入、熟練度、個人 Key 與音域筆記、深色模式、離線使用。資料只存在本機瀏覽器（IndexedDB），可匯出／匯入 JSON 備份。

## 開發

    npm install
    npm run dev      # 本機開發
    npm run build    # 輸出到 dist/（單一 index.html + manifest + service worker + 圖示）

把 `dist/` 放到任何 HTTPS 靜態主機（GitHub Pages、Netlify、Cloudflare Pages）就能安裝到手機主畫面並離線使用。

## 部署

推送到 `main` 後，GitHub Actions 會自動打包並部署到 https://xinyannn1.github.io/songbook/ （repo 的 Settings → Pages → Source 需設為 GitHub Actions）。
