# インスリン・注射物品計算

Google Sheets「クラウドインスリン・注射物品計算 V2」の MAIN タブを基にした、スマホ対応の交付数集計アプリです。Next.js で静的サイトを生成し、GitHub Pages で配信できます。

## 使い方

- 処方済みの朝・昼・夕のボーラス、基礎インスリン、アウィクリ700の単位を入力します。空欄は0単位として集計します。通常／XRは基礎インスリン欄で選択します。
- 初期の交付期間は4週です。4・8・12週のボタンと、1〜13週の選択欄があります。交付数欄には全13週の一覧を表示します。
- 左上の「クリア」で単位欄を空にし、基礎製剤を通常に戻します。選択した週数と物品設定は保持します。
- 右上の「設定」で、月あたりの測定回数と包装入数を変更できます。初期値は測定60回／月、注射針70本／箱、センサー30枚／箱、穿刺針30個／箱です。物品設定はブラウザに保存し、処方単位はページを開いている間だけ保持します。

交付数は元シートと同じ総量・切り上げ方式による目安です。交付前に処方内容・製剤・包装を照合してください。針数はシートと同様に入力された各投与枠を1回として集計します。1回の投与で複数本のペンを使う場合などは、実際に使用する針数を別途確認してください。

## GitHub Pagesへの配置

1. ZIPを展開し、中の `.github` と `.gitignore` を含む全ファイルをリポジトリのルートに置きます。
2. リポジトリの **Settings → Pages → Build and deployment → Source** で **GitHub Actions** を選びます。
3. **Actions → Deploy to GitHub Pages → Run workflow** を実行します。以降は `main` へのプッシュで再ビルド・配信します。公開URLはデプロイ完了後に **Settings → Pages** に表示されます。

ワークフローは GitHub Pages のベースパスを取得し、Next.js のビルドに渡します。リポジトリ名をソースコードに書く必要はありません。[GitHub Pagesの設定手順](https://docs.github.com/ja/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## ローカルでの実行

Node.js 22 以上（GitHub Actions と同じ 24 を推奨）で実行します。

```sh
npm ci
npm run dev
```

ブラウザで http://localhost:3000 を開きます。計算式のテストは `npm test`、静的ファイルの生成は `npm run build` です。生成先は `out/` です。
