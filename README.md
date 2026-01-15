# SD PNGInfo LAN Gallery

Stable Diffusion（A1111 / Forge / reForge / ComfyUI など）で生成した **PNG画像を LAN 内ブラウザから閲覧**し、
**埋め込まれたプロンプト・Negative Prompt・生成パラメータを表示／コピー**できる軽量ギャラリーです。

> 特徴：
>
> * Node.js（Express）だけで動作
> * LAN 内公開（外部トンネル不要）
> * サムネ一覧＋フォルダ移動
> * PNG の `tEXt / iTXt / zTXt` からメタ情報を抽出
> * Others を **Core（主要項目）** と **Other KV（残り）** に分離

---

## デモイメージ

* 左：画像サムネ一覧（最新順）
* 右：PNG Info

  * Prompt / Negative prompt
  * **Core**（Steps / Sampler / CFG / Seed / Size / Model / VAE …）
  * Other KV（テーブル表示）
  * ワンクリックコピー

---

## 動作要件

* Node.js 18 以上（推奨）
* LAN 内ネットワーク
* PNG にメタ情報が埋め込まれていること

> ⚠️ 生成後に画像を保存し直す・圧縮する・SNSに送ると、
> メタ情報（PNGチャンク）が削除される場合があります。

---

## インストール

```bash
mkdir sd-pnginfo-lan && cd sd-pnginfo-lan
npm init -y
npm install express
```

`server.js` を作成し、リポジトリのコードを配置してください。

---

## 起動方法

```bash
ROOT_DIR="/path/to/stable-diffusion/outputs" PORT=8080 node server.js
```

* `ROOT_DIR` : 公開したい画像フォルダ

  * 例（A1111 / reForge）: `outputs/txt2img-images`
  * 例（ComfyUI）: `output`
* `PORT` : 任意（デフォルト 8080）

ブラウザからアクセス：

```
http://<サーバーPCのIP>:8080
```

---

## 機能一覧

### 画像閲覧

* サムネイルのタイル表示
* フォルダ移動（親フォルダに戻る対応）
* クリックで原寸表示（別タブ）

### PNG Info 表示

* Prompt（複数行対応）
* Negative prompt
* Others（生成パラメータ）

### Others の整理

#### Core（主要項目）

以下のキーを自動抽出して入力欄として表示します：

* Steps
* Sampler
* CFG scale
* Seed
* Size
* Model / Model name / Model hash
* VAE / VAE name / VAE hash
* Clip skip
* Denoising strength
* Hires upscale / Hires upscaler

※ 値が存在するもののみ表示

#### Other KV

* Core に含まれないキーを **Key / Value テーブル**で表示
* 読みやすく整理

### コピー機能

* Copy Prompt
* Copy Negative
* **Copy Core（Key: Value 形式）**
* Copy Other KV
* Copy Raw（A1111形式そのまま）
* Copy All（Prompt + Negative + Params）

---

## 対応フォーマット

### 対応

* PNG

  * `tEXt` / `iTXt` / `zTXt`
  * `parameters` キー（A1111 / Forge / reForge）

### 非対応（または制限あり）

* メタ情報を含まない PNG
* JPG / WebP（現状は未対応）
* ComfyUI で workflow/prompt を PNG に保存していない場合

---

## メタ情報が表示されない場合

以下を確認してください：

1. 生成UIの設定で **PNGメタ保存が有効**になっているか
2. 生成直後のオリジナルPNGを見ているか
3. 画像を別アプリで再保存していないか

### PNGチャンク確認（任意）

```bash
python3 - <<'PY'
import struct, sys
b=open(sys.argv[1],'rb').read(); o=8; s=set()
while o+8<=len(b):
 l=struct.unpack('>I',b[o:o+4])[0]; t=b[o+4:o+8].decode(); s.add(t); o=o+8+l+4
 if t=='IEND': break
print(sorted(s))
PY your.png
```

`tEXt / iTXt / zTXt` が出なければ、メタ情報は含まれていません。

---

## セキュリティ注意

* 本ツールは **LAN 内利用前提**です
* ルーターのポート開放はしないでください
* 必要に応じて OS ファイアウォールでポート制御してください

---

## 今後の拡張アイデア

* Width / Height 分離表示
* Sampler / Scheduler 分離
* ComfyUI workflow / prompt 表示対応
* 検索（prompt / model / sampler）
* Basic認証
* モバイルUI最適化

---

## ライセンス

MIT License

---

## 作者向けメモ

* Node.js / Express
* PNG チャンクを自前パース
* A1111系 parameters 文字列をヒューリスティック解析
* 依存を極力増やさない設計
