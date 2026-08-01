# 保育園送迎タイムライン

夫婦で「今日は誰が送り・迎えを担当するか」を決めるためのPWA（Vite + React）。

## 夫婦間でデータを共有する（Firebase設定）

このアプリは2人の端末でリアルタイムにデータを同期するため、無料のFirebase（Googleのサービス）を使っています。以下の手順で自分専用のFirebaseプロジェクトを作ってください（10分程度、クレジットカード登録不要）。

1. https://console.firebase.google.com/ を開き、Googleアカウントでログイン
2. 「プロジェクトを追加」→ 好きな名前を入力（例：`nursery-timeline`）→ Googleアナリティクスは「無効にする」でOK → 作成
3. 左メニューの「Firestore Database」→「データベースの作成」
   - ロケーションは `asia-northeast1`（東京）などお好みで
   - モードは「テストモードで開始」を選択
4. 作成後、「ルール」タブを開き、以下の内容に置き換えて「公開」：
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /{document=**} {
         allow read, write: if true;
       }
     }
   }
   ```
   ⚠️ このルールは「URLとFirebaseの設定値を知っていれば誰でも読み書きできる」状態です。夫婦2人だけで使う前提であれば実用上のリスクは低いですが、公開リポジトリのソースコードに設定値をそのまま載せる場合は、この点をご理解のうえご利用ください（気になる場合はログイン機能の追加も可能です。その際は改めてご相談ください）。
5. 左メニューの「プロジェクトの概要」→ 歯車アイコン →「プロジェクトの設定」→ 下の方の「マイアプリ」→ `</>`（ウェブ）アイコンをクリックしてアプリを登録（ホスティングの設定はスキップでOK）
6. 表示された `firebaseConfig` の中身（`apiKey`や`projectId`など）を、このプロジェクトの `src/firebaseConfig.js` の該当箇所にコピペで置き換える
7. `npm install`（`firebase`パッケージが入ります）→ 変更をコミットしてpush → GitHub Actionsが自動で再デプロイ

これで、どちらのiPhoneで入力しても数秒以内にもう片方の画面にも反映されるようになります。オフラインでも今まで通り使え、オンラインに戻ったタイミングで自動的に同期されます。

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
