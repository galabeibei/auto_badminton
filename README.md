# 🏸 羽中遨翔 — 羽球排點系統

一個給羽球團練 / 揪團活動使用的免費排點（配對上場）小工具。純前端網頁，不需要伺服器、不需要登入，開啟即可用。

依 ELO 風格積分自動配對對戰組合、依「欠場」帳本保證每個人打的場數接近、盡量避免同一批人一直同場（當過隊友或對手都算）。新版不再提前排好幾輪，而是**場地空出來時才從場邊的人組隊**，所以永遠不會有「有空場但沒人能上」的情況。

## 線上試用

- 👉 正式版：**<https://galabeibei.github.io/auto_badminton/>**
- 🧪 試用版：**<https://galabeibei.github.io/auto_badminton/beta/>**（試用中的改動，目前是「加強換組」：當過對手也算重複，比較不會整晚跟同一批人同場）

不用安裝、不用註冊，手機或電腦開啟即可使用。正式版標題列的「試用新版」可以進到試用版，試用版有 Beta 標示和「回到正式版」；兩邊共用同一份存檔，同一晚可以中途切換。舊版（`classic` 分支）已於 2026-12-11 下架；新版的設計說明見 [`docs/REDESIGN.md`](./docs/REDESIGN.md)。

> 這是原始 [`badminton/`](../) 專案的重寫版本。完整的功能規格與架構設計說明請見 [`docs/SPEC.md`](./docs/SPEC.md) 與 [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)。

## 功能特色

- 三種對戰模式：相近 (A)、平衡 (B)、混合 (C，讓每個人兩種都打得到)
- 場地空出時才組隊：一定包含最該上的人（欠最多場），其餘依欠場、休息、重複組合、兩隊實力、程度差一起計算
- 「休息與換組」設定：休息優先、折衷（建議）、換組優先——人數剛好卡住時，決定要讓剛下場的人休息，還是先換不同的人
- 固定搭檔：兩人都在場邊時一定同隊上場
- 大廳顯示每面空場的下一組，並預覽接下來的組（2 面場看 2 組）：連場上快打完的人也算進去，標示預估時間、接哪一面場、等誰下場
- 預覽會隨場上狀況變動；按「鎖定」可以固定那一組的人和順位（不插隊，可以解除、上移、下移）
- 候位清單標示已打場數、剛下場、等搭檔與預估等待時間
- 「復原」可以一步步取消大廳的上一步（按錯勝負時直接復原）
- 手動分組會被系統算進公平帳本，多打的場數之後自動補回
- 選手名單支援手動新增、文字貼上匯入、CSV 檔案上傳、Google 試算表連結匯入、一鍵產生測試選手
- 順位在條件相同時不以積分決定（不會固定晾著積分最低的人），而是每場重新輪替
- 手動分組、點選／長按交換或修改選手、系統建議「換一組」與「鎖定」，鎖定的分組可以調整上場順序
- 選手積分可隨時在名單中修改，之後的建議直接依新積分計算
- 瀏覽器裡還有舊版的存檔時，首頁可以帶入舊版進行中的名單和紀錄；名單頁的「複製名單」可以貼到其他裝置的「批量匯入」
- 語音報名上場（瀏覽器原生 Text-to-Speech）
- 完整的積分升降、勝率、等待時間、同隊/對戰次數統計，以及比賽歷史紀錄
- 瀏覽器重新整理不會遺失資料（自動存檔於 localStorage，重新載入時可選擇回復）
- 主題選擇：經典預設、打官司風、吃吃喝喝風、名偵探風、希臘神話風、科技風、保險業務風、旅遊風、麻將大師風、夢幻童話風、廢材風，連畫面用語與語音報名都跟著主題換，點選即時套用並記住選擇

## 開發

需要 [Node.js](https://nodejs.org/)（建議 18 以上版本）。

```bash
npm install       # 安裝套件
npm run dev       # 啟動開發伺服器 (http://localhost:5173)
npm test          # 執行測試 (Vitest)
npm run build     # 建置正式版靜態檔案到 dist/
npm run preview   # 預覽建置後的成果
npm run lint      # 執行 ESLint 檢查
```

## 專案結構

```
src/
├── domain/     # 純商業邏輯（排點引擎、公平帳本、ELO 計算、CSV 解析…），不依賴 React，可獨立測試
├── state/      # 應用程式狀態機（單一 reducer + localStorage 持久化）
├── hooks/      # 連接 domain 與 React 生命週期的橋樑
├── theme/      # 主題定義（色盤、字型、背景），建置時轉成 CSS 變數，切換 <html data-theme> 即可換膚
├── components/ # 共用 UI 元件（ui / player / match / stats / theme / modals）
├── screens/    # 7 個精靈流程畫面（首頁 → 場地 → 模式 → 休息與換組 → 名單 → 比賽大廳 → 結算）
└── sim/        # 模擬一整晚的排點（真正的 reducer + 引擎），測試用來鎖住公平與品質指標
```

詳細分層原則與各檔案職責說明請見 [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)。

## 部署到 GitHub Pages

本專案已內建 [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml)，設定完成後每次 push 到 `main` 分支會自動建置並部署。同一個網站放兩個版本：`main` 在原網址，試用中的分支（`deploy.yml` 的 `TRIAL_BRANCH`，目前是 `more-variety`）在 `/beta/`；push 到試用分支也會自動重新部署。轉正、換下一個試用分支的做法見 [`docs/REDESIGN.md`](./docs/REDESIGN.md) 第 8 節。

1. Fork 或建立你自己的 GitHub repository，把這個資料夾（`badminton_match/`）的內容放到 repo 根目錄。
2. 到該 repo 的 **Settings → Pages**，「Build and deployment」的 Source 選擇 **GitHub Actions**。
3. Push 到 `main` 分支，等待 Actions 執行完成，網站就會發布在 `https://<你的帳號>.github.io/<repo 名稱>/`。

本專案的正式網址為 <https://galabeibei.github.io/auto_badminton/>。

若不想用 GitHub Actions，也可以本機執行 `npm run build` 後，把 `dist/` 資料夾內容手動部署到任何靜態網站空間（`vite.config.ts` 使用相對路徑 `base: './'`，放在任何子路徑下都能正常運作）。

## 授權

本專案**保留所有權利，未授予任何授權（All Rights Reserved）**。原始碼公開僅供瀏覽與參考，未經著作權人書面同意，不得複製、修改、散布或另作他用。詳見 [`LICENSE.md`](./LICENSE.md)。
