# 保育園送迎タイムライン

夫婦で「今日は誰が送り・迎えを担当するか」を決めるためのPWA（Vite + React）。

## ローカルで動かす

```bash
npm install
npm run dev
```

`http://localhost:5173` が開きます。スマホでの見え方を確認したい場合はブラウザの幅を狭めるか、開発者ツールのデバイスモードを使ってください。

## ビルド

```bash
npm run build
npm run preview   # ビルド結果をローカルで確認
```

## GitHub Pagesに公開する

### 方法A：GitHub Actionsで自動デプロイ（おすすめ）

1. このフォルダの中身をGitHubリポジトリにpush（`git init` → `git add .` → `git commit` → `git remote add origin ...` → `git push`）。
2. リポジトリの **Settings → Pages** で、Source を **GitHub Actions** に設定。
3. `main` ブランチにpushするたびに `.github/workflows/deploy.yml` が自動でビルド・公開します（初回はActionsタブで進行状況を確認できます）。
4. 数分後、`https://<ユーザー名>.github.io/<リポジトリ名>/` で公開されます。

### 方法B：手動デプロイ（gh-pagesパッケージ）

```bash
npm run deploy
```

`dist` フォルダの内容が `gh-pages` ブランチにpushされます。リポジトリの **Settings → Pages** で Source を `gh-pages` ブランチに設定してください。

## PWAとしてインストール

公開後、スマホでURLを開き、Safariなら「共有 → ホーム画面に追加」、Androidなら「ホーム画面に追加」でアプリのようにインストールできます。オフライン起動やアイコンは `vite-plugin-pwa` が自動生成します。

## データについて

すべてのデータ（設定・その日の予定など）はブラウザの `localStorage` に保存されます。サーバーには一切送信されません。同じブラウザ・同じ端末でしか共有されない点にご注意ください（家族間でリアルタイム共有したい場合は、別途バックエンド／DBの追加が必要です）。

## アイコンの差し替え

`public/icons/` 内のPNGは仮のプレースホルダーです。お好みのアイコンに差し替える場合は同じファイル名・サイズ（192×192 / 512×512、maskable版は余白多め）で上書きしてください。

## ファイル構成

```
├── index.html
├── vite.config.js       # PWAプラグイン設定（マニフェスト・Service Worker）
├── src/
│   ├── main.jsx
│   └── App.jsx           # アプリ本体
├── public/icons/         # PWAアイコン
└── .github/workflows/    # GitHub Pages自動デプロイ
```
