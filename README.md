# 会話30

30日間で、旅先で友達をつくれる英語・中国語の会話力を目指す、自分専用の学習アプリ（iPhoneのホーム画面から使うPWA）。

- 公開するフォルダは `app/` だけ。サーバー処理・課金・APIキーなし
- 学習記録はiPhoneの中だけに保存。録音は保存も送信もしない
- iPhoneへの入れ方：[docs/iphone.md](docs/iphone.md)
- 技術と方式の比較、設計：[docs/design.md](docs/design.md)

## 教材を直す
`content/` のテキストを編集し、次を実行する。ピンインと声調変化は自動で付く。

    npm install
    npm run build
    npm test

PCで試すときは `npm run serve` の後に http://localhost:4173 を開く。
