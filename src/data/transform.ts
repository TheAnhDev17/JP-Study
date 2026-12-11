/** "Viết lại câu" drill: passive · potential · causative · causative-passive in work situations (static, checked locally, AI on request). */

export type TransformKind = 'ukemi' | 'kanou' | 'shieki' | 'shiekiukemi';

export const KIND_LABEL: Record<TransformKind, string> = {
  ukemi: 'Bị động',
  kanou: 'Khả năng',
  shieki: 'Sai khiến',
  shiekiukemi: 'Bị động sai khiến',
};

export interface TransformQ {
  kind: TransformKind;
  /** sentence to rewrite */
  src: string;
  /** what to do (Vietnamese) */
  task: string;
  /** meaning of the model answer */
  vi: string;
  /** accepted answers, the first is the model */
  answers: string[];
  explain: string;
}

/** Conjugation table: 受身 / 可能 / 使役 / 使役受身. */
export const CONJ: { group: string; base: string; ukemi: string; kanou: string; shieki: string; shiekiukemi: string }[] = [
  { group: 'Nhóm 1', base: '書く', ukemi: '書かれる', kanou: '書ける', shieki: '書かせる', shiekiukemi: '書かされる / 書かせられる' },
  { group: 'Nhóm 1', base: '待つ', ukemi: '待たれる', kanou: '待てる', shieki: '待たせる', shiekiukemi: '待たされる / 待たせられる' },
  { group: 'Nhóm 1 (〜す)', base: '直す', ukemi: '直される', kanou: '直せる', shieki: '直させる', shiekiukemi: '直させられる' },
  { group: 'Nhóm 2', base: '調べる', ukemi: '調べられる', kanou: '調べられる', shieki: '調べさせる', shiekiukemi: '調べさせられる' },
  { group: 'Nhóm 3', base: 'する', ukemi: 'される', kanou: 'できる', shieki: 'させる', shiekiukemi: 'させられる' },
  { group: 'Nhóm 3', base: '来る', ukemi: '来られる', kanou: '来られる', shieki: '来させる', shiekiukemi: '来させられる' },
];

export const CONJ_NOTES = [
  'Bị động sai khiến nhóm 1 có dạng rút gọn 〜される (書かされる); động từ tận cùng 〜す chỉ có 〜させられる (直させられる).',
  'Khả năng nhóm 2 và 来る: dùng 見られる / 来られる. Dạng bỏ ら (見れる, 来れる) là văn nói, tránh trong công việc.',
  'Câu chủ động → bị động: người làm + に (hoặc によって khi nói về tạo ra / văn bản trang trọng), vật bị tác động thành chủ ngữ が / は.',
  'Sai khiến: động từ gốc có tân ngữ を → người bị sai + に; không có tân ngữ → người + を (行かせる, 帰らせる).',
];

const Q = (kind: TransformKind, src: string, task: string, answers: string[], explain: string) => ({ kind, src, task, answers, explain });

const ITEMS = [
  // ---- 受身 ----
  Q('ukemi', '課長が私を褒めました。', 'Bị động, chủ ngữ là 私.', ['私は課長に褒められました。', '課長に褒められました。'], '褒める (nhóm 2) → 褒められる. Người khen (課長) đi với に.'),
  Q('ukemi', 'お客様が設計書のミスを指摘しました。', 'Bị động, chủ ngữ là 私 (mình bị khách chỉ ra lỗi).', ['お客様に設計書のミスを指摘されました。', '私はお客様に設計書のミスを指摘されました。'], '指摘する → 指摘される. Tân ngữ ミスを giữ nguyên, người chỉ ra + に.'),
  Q('ukemi', '部長が私に急ぎの仕事を頼みました。', 'Bị động, chủ ngữ là 私.', ['私は部長に急ぎの仕事を頼まれました。', '部長に急ぎの仕事を頼まれました。'], '頼む (nhóm 1) → 頼まれる. Người nhờ + に, việc được nhờ vẫn を.'),
  Q('ukemi', '会社は来月新しいシステムを導入します。', 'Bị động, chủ ngữ là 新しいシステム, bỏ người làm.', ['来月新しいシステムが導入されます。', '新しいシステムが来月導入されます。', '新しいシステムは来月導入されます。'], 'Thông báo chung: vật thành chủ ngữ, bỏ người làm → 導入されます.'),
  Q('ukemi', '誰かがテストデータを削除しました。', 'Bị động, chủ ngữ là テストデータ, bỏ người làm.', ['テストデータが削除されました。', 'テストデータは削除されました。', 'テストデータが誰かに削除されました。'], 'Không rõ ai làm → bị động bỏ người: 削除されました.'),
  Q('ukemi', '同僚が急に休んだので、困りました。', 'Bị động gây phiền (迷惑の受身), chủ thể là tôi.', ['同僚に急に休まれて、困りました。', '同僚に急に休まれたので、困りました。'], 'Tự động từ cũng chia bị động được khi mình chịu phiền: 休む → 休まれる, người gây phiền + に.'),
  Q('ukemi', 'お客様が何度も仕様を変えました。', 'Bị động gây phiền, chủ thể là chúng tôi.', ['お客様に何度も仕様を変えられました。', '私たちはお客様に何度も仕様を変えられました。'], '変える → 変えられる. Ý than phiền: bị khách đổi spec nhiều lần (chỉ nói trong nội bộ).'),
  Q('ukemi', '後輩が私のコードを勝手に修正しました。', 'Bị động (bị người khác làm gì đồ của mình), chủ thể là 私.', ['私は後輩にコードを勝手に修正されました。', '後輩にコードを勝手に修正されました。', '後輩に私のコードを勝手に修正されました。'], 'Bị động sở hữu: 私は + người làm に + đồ của mình を + V-られる. Không nói 私のコードは後輩に修正された khi muốn nhấn mình chịu ảnh hưởng.'),
  Q('ukemi', '多くの企業がこのライブラリを使っています。', 'Bị động, chủ ngữ là このライブラリ.', ['このライブラリは多くの企業に使われています。', 'このライブラリは多くの企業で使われています。'], '使う → 使われる. Trạng thái đang được dùng → 使われています.'),
  Q('ukemi', '会議で田中さんがこの問題を取り上げました。', 'Bị động, chủ ngữ là この問題, bỏ người làm.', ['この問題は会議で取り上げられました。', '会議でこの問題が取り上げられました。', 'この問題が会議で取り上げられました。'], '取り上げる (nhóm 2) → 取り上げられる.'),
  Q('ukemi', '山田さんがこの設計書を作成しました。', 'Bị động trang trọng, chủ ngữ là この設計書, giữ người làm.', ['この設計書は山田さんによって作成されました。', 'この設計書は山田さんによって作成されたものです。'], 'Động từ tạo ra (作成する, 開発する, 書く) → người làm đi với によって, không dùng に.'),
  Q('ukemi', 'ユーザーがこの機能をよく使います。', 'Bị động, chủ ngữ là この機能.', ['この機能はユーザーによく使われます。', 'この機能はユーザーによく使われています。'], '使う → 使われる, người dùng + に.'),
  Q('ukemi', 'システムが毎晩自動でバックアップを取ります。', 'Bị động, chủ ngữ là バックアップ, bỏ người làm.', ['バックアップは毎晩自動で取られます。', '毎晩自動でバックアップが取られます。', 'バックアップは毎晩自動で取られています。'], '取る → 取られる. Mô tả hệ thống: vật làm chủ ngữ, bỏ chủ thể máy.'),
  Q('ukemi', 'お客様が私に進捗を聞きました。', 'Bị động, chủ ngữ là 私.', ['私はお客様に進捗を聞かれました。', 'お客様に進捗を聞かれました。'], '聞く → 聞かれる. Việc bị hỏi (進捗) vẫn giữ を.'),
  Q('ukemi', 'PMが私をレビュー担当に選びました。', 'Bị động, chủ ngữ là 私.', ['私はPMにレビュー担当に選ばれました。', 'PMにレビュー担当に選ばれました。'], '選ぶ → 選ばれる. 私を → 私は (chủ ngữ).'),
  Q('ukemi', '先輩が私を飲み会に誘いました。', 'Bị động, chủ ngữ là 私.', ['私は先輩に飲み会に誘われました。', '先輩に飲み会に誘われました。'], '誘う → 誘われる.'),
  Q('ukemi', '次のバージョンでこの不具合を修正します。', 'Bị động, chủ ngữ là この不具合.', ['この不具合は次のバージョンで修正されます。', '次のバージョンでこの不具合は修正されます。', '次のバージョンでこの不具合が修正されます。'], 'Báo cho khách / người dùng: lỗi được sửa → 修正されます.'),
  Q('ukemi', '監視ツールがエラーを検知しました。', 'Bị động, chủ ngữ là エラー, giữ người/vật làm.', ['エラーが監視ツールによって検知されました。', 'エラーは監視ツールによって検知されました。', 'エラーが監視ツールで検知されました。'], 'Chủ thể là máy / công cụ → によって (hoặc で) tự nhiên hơn に.'),
  Q('ukemi', 'お客様が私の説明を誤解しました。', 'Bị động, chủ thể là 私.', ['私はお客様に説明を誤解されました。', 'お客様に説明を誤解されました。', 'お客様に私の説明を誤解されました。'], 'Bị động sở hữu: 私は + お客様に + 説明を + 誤解された.'),
  Q('ukemi', '上司が私に「もっと早く報告して」と注意しました。', 'Bị động, chủ ngữ là 私.', ['私は上司に「もっと早く報告して」と注意されました。', '上司に「もっと早く報告して」と注意されました。'], '注意する → 注意される; phần trích dẫn 「…」と giữ nguyên.'),

  // ---- 可能 ----
  Q('kanou', '私は日本語の仕様書を読むことができます。', 'Dùng thể khả năng thay 〜ことができる.', ['私は日本語の仕様書が読めます。', '日本語の仕様書が読めます。', '私は日本語の仕様書を読めます。', '日本語の仕様書を読めます。'], '読む (nhóm 1) → 読める. Đối tượng thường chuyển を → が (を vẫn chấp nhận).'),
  Q('kanou', '明日までにこのバグを直すことができますか。', 'Dùng thể khả năng.', ['明日までにこのバグが直せますか。', '明日までにこのバグを直せますか。'], '直す → 直せる.'),
  Q('kanou', '来週の会議に出ることができません。', 'Dùng thể khả năng.', ['来週の会議に出られません。'], '出る (nhóm 2) → 出られる. Không nói 出れません (bỏ ら) trong công việc.'),
  Q('kanou', 'このツールを使うと、ログを簡単に確認することができます。', 'Dùng thể khả năng.', ['このツールを使うと、ログが簡単に確認できます。', 'このツールを使うと、ログを簡単に確認できます。'], '確認する → 確認できる (する → できる).'),
  Q('kanou', '金曜日までにテストを終わらせることができます。', 'Dùng thể khả năng.', ['金曜日までにテストを終わらせられます。'], '終わらせる (nhóm 2) → 終わらせられる.'),
  Q('kanou', '私は朝7時に来ることができます。', 'Dùng thể khả năng.', ['私は朝7時に来られます。', '朝7時に来られます。'], '来る → 来られる (こられる). 来れる là văn nói.'),
  Q('kanou', '新人でもこの手順を覚えることができます。', 'Dùng thể khả năng.', ['新人でもこの手順が覚えられます。', '新人でもこの手順を覚えられます。'], '覚える (nhóm 2) → 覚えられる.'),
  Q('kanou', '今日は残業することができません。', 'Dùng thể khả năng.', ['今日は残業できません。'], '残業する → 残業できる.'),
  Q('kanou', 'このサーバーには1000人まで同時に接続することができます。', 'Dùng thể khả năng.', ['このサーバーには1000人まで同時に接続できます。'], '接続する → 接続できる.'),
  Q('kanou', 'VPNがないと社内システムに入ることができません。', 'Dùng thể khả năng.', ['VPNがないと社内システムに入れません。'], '入る (nhóm 1) → 入れる (はいれる).'),
  Q('kanou', '本番環境のデータを見ることができますか。', 'Dùng thể khả năng.', ['本番環境のデータが見られますか。', '本番環境のデータを見られますか。'], '見る (nhóm 2) → 見られる. 見れますか là văn nói.'),
  Q('kanou', '私は中国語を話すことができません。', 'Dùng thể khả năng.', ['私は中国語が話せません。', '中国語が話せません。', '私は中国語を話せません。'], '話す → 話せる; đối tượng thường đi với が.'),
  Q('kanou', '来週なら、打ち合わせの時間を取ることができます。', 'Dùng thể khả năng.', ['来週なら、打ち合わせの時間が取れます。', '来週なら、打ち合わせの時間を取れます。'], '取る → 取れる. 時間が取れる là cụm rất hay dùng khi hẹn lịch.'),
  Q('kanou', 'この画面ではファイルを3つまでアップロードすることができます。', 'Dùng thể khả năng.', ['この画面ではファイルを3つまでアップロードできます。', 'この画面ではファイルが3つまでアップロードできます。'], 'アップロードする → アップロードできる.'),
  Q('kanou', '今の工数では、全部の機能を作ることはできません。', 'Dùng thể khả năng (giữ ý nhấn は).', ['今の工数では、全部の機能は作れません。'], '作る → 作れる. 〜ことはできない → đối tượng + は + 作れない để nhấn "không làm hết được".'),
  Q('kanou', '時間がなかったので、資料を全部読むことができませんでした。', 'Dùng thể khả năng.', ['時間がなかったので、資料を全部読めませんでした。', '時間がなかったので、資料が全部読めませんでした。'], '読む → 読める → 読めませんでした.'),
  Q('kanou', 'この部屋からオンライン会議に参加することができます。', 'Dùng thể khả năng.', ['この部屋からオンライン会議に参加できます。'], '参加する → 参加できる.'),
  Q('kanou', '午後なら、すぐに電話に出ることができます。', 'Dùng thể khả năng.', ['午後なら、すぐに電話に出られます。'], '出る → 出られる.'),
  Q('kanou', 'このエラーは再現することができません。', 'Dùng thể khả năng.', ['このエラーは再現できません。'], '再現する → 再現できる.'),
  Q('kanou', '新しいPCが届いたら、すぐに作業を始めることができます。', 'Dùng thể khả năng.', ['新しいPCが届いたら、すぐに作業が始められます。', '新しいPCが届いたら、すぐに作業を始められます。'], '始める (nhóm 2) → 始められる.'),

  // ---- 使役 ----
  Q('shieki', '新人がテストケースを作ります。', 'Sai khiến: tôi bảo / cho người mới làm.', ['私は新人にテストケースを作らせます。', '新人にテストケースを作らせます。'], '作る → 作らせる. Có tân ngữ (テストケースを) → người bị sai + に.'),
  Q('shieki', '部下が客先に行きます。', 'Sai khiến: tôi cử cấp dưới đi.', ['私は部下を客先に行かせます。', '部下を客先に行かせます。'], '行く không có tân ngữ → người bị sai + を: 部下を行かせる.'),
  Q('shieki', 'メンバーが毎朝進捗を報告します。', 'Sai khiến: người bắt là リーダー.', ['リーダーはメンバーに毎朝進捗を報告させます。', 'リーダーがメンバーに毎朝進捗を報告させます。'], '報告する → 報告させる; có 進捗を → メンバーに.'),
  Q('shieki', '新人が議事録を書きました。', 'Sai khiến: người bảo là 課長.', ['課長は新人に議事録を書かせました。', '課長が新人に議事録を書かせました。'], '書く → 書かせる.'),
  Q('shieki', '後輩が先に帰りました。', 'Sai khiến (cho phép): tôi cho đàn em về trước.', ['私は後輩を先に帰らせました。', '後輩を先に帰らせました。'], '帰る (nhóm 1, ngoại lệ) → 帰らせる; không có tân ngữ → 後輩を.'),
  Q('shieki', '開発チームがバグを修正しました。', 'Sai khiến: người bảo là PM.', ['PMは開発チームにバグを修正させました。', 'PMが開発チームにバグを修正させました。'], '修正する → 修正させる.'),
  Q('shieki', 'メンバーが残業しました。', 'Sai khiến: người bắt là 部長.', ['部長はメンバーに残業させました。', '部長はメンバーを残業させました。', '部長がメンバーに残業させました。'], '残業する → 残業させる. Không tân ngữ nên を cũng đúng; に hay dùng hơn với nghĩa giao việc.'),
  Q('shieki', '後輩がこの機能を担当します。', 'Sai khiến: tôi giao cho đàn em.', ['私は後輩にこの機能を担当させます。', '後輩にこの機能を担当させます。'], '担当する → 担当させる.'),
  Q('shieki', '新人が自由に意見を言います。', 'Sai khiến (cho phép): người cho là リーダー.', ['リーダーは新人に自由に意見を言わせます。', 'リーダーが新人に自由に意見を言わせます。'], '言う → 言わせる (う → わ).'),
  Q('shieki', '設計が来週までに完了します。', 'Sai khiến với vật: chúng tôi làm cho thiết kế xong.', ['来週までに設計を完了させます。', '設計を来週までに完了させます。'], 'Tự động từ 完了する + させる → làm cho việc xảy ra; vật đổi が → を.'),
  Q('shieki', '修正内容が本番環境に反映されます。', 'Sai khiến với vật: chúng tôi đưa nội dung sửa lên production.', ['修正内容を本番環境に反映させます。'], '反映させる: mình chủ động làm cho thay đổi được áp dụng; が → を.'),
  Q('shieki', 'お客様が待ちました。', 'Sai khiến + しまう: tôi đã để khách phải chờ (xin lỗi).', ['お客様を待たせてしまいました。', '私はお客様を待たせてしまいました。'], '待つ → 待たせる; không tân ngữ → お客様を. 〜てしまいました thể hiện áy náy (お待たせしました cũng từ đây).'),
  Q('shieki', 'お客様が心配しました。', 'Sai khiến + しまう: tôi đã làm khách lo (xin lỗi).', ['お客様を心配させてしまいました。', 'お客様に心配させてしまいました。'], 'Động từ cảm xúc (心配する, 困る, 驚く) + させる = làm ai đó cảm thấy…; người + を.'),
  Q('shieki', '私がこの件を担当します。', 'Xin phép (〜させてください).', ['この件は私に担当させてください。', 'この件を私に担当させてください。', '私にこの件を担当させてください。'], 'Xin được làm: V-させてください; người làm (mình) + に.'),
  Q('shieki', '少し考えます。', 'Xin phép (〜させてください).', ['少し考えさせてください。'], '考える → 考えさせる → 考えさせてください: "cho tôi suy nghĩ chút" — cách từ chối / hoãn lịch sự.'),
  Q('shieki', '本日は早く帰ります。', 'Xin phép khiêm nhường (〜させていただきます).', ['本日は早く帰らせていただきます。', '本日は早めに帰らせていただきます。'], '帰る → 帰らせる → 帰らせていただきます.'),
  Q('shieki', '私から説明します。', 'Xin phép khiêm nhường (〜させていただきます).', ['私から説明させていただきます。'], '説明する → 説明させていただきます.'),
  Q('shieki', '明日休みたいです。', 'Xin phép lịch sự với cấp trên (〜させてください / いただけませんか).', ['明日休ませていただけませんか。', '明日休ませていただけないでしょうか。', '明日休ませてください。'], '休む → 休ませる → 休ませていただけないでしょうか (lịch sự nhất).'),
  Q('shieki', '資料を確認してから、返事します。', 'Xin phép khiêm nhường (〜させていただきます).', ['資料を確認してから、返事させていただきます。', '資料を確認してから、お返事させていただきます。', '資料を確認させていただいてから、返事します。'], '返事する → 返事させていただきます; お返事 lịch sự hơn.'),
  Q('shieki', 'メンバーが新しいツールを試します。', 'Sai khiến: tôi cho thành viên dùng thử.', ['私はメンバーに新しいツールを試させます。', 'メンバーに新しいツールを試させます。'], '試す → 試させる (〜す → 〜させる).'),

  // ---- 使役受身 ----
  Q('shiekiukemi', '部長は私に報告書を書き直させました。', 'Bị động sai khiến, chủ ngữ là 私.', ['私は部長に報告書を書き直させられました。', '部長に報告書を書き直させられました。'], '書き直す tận cùng 〜す → chỉ có 書き直させられる (không rút gọn).'),
  Q('shiekiukemi', '上司は私に毎日日報を書かせます。', 'Bị động sai khiến, chủ ngữ là 私.', ['私は上司に毎日日報を書かされます。', '私は上司に毎日日報を書かせられます。', '上司に毎日日報を書かされます。', '上司に毎日日報を書かせられます。'], '書く → 書かせられる, rút gọn 書かされる (hay dùng hơn).'),
  Q('shiekiukemi', 'お客様は私たちを1時間待たせました。', 'Bị động sai khiến, chủ ngữ là 私たち.', ['私たちはお客様に1時間待たされました。', '私たちはお客様に1時間待たせられました。', 'お客様に1時間待たされました。'], '待つ → 待たされる / 待たせられる: bị bắt phải chờ.'),
  Q('shiekiukemi', '先輩は私にお酒を飲ませました。', 'Bị động sai khiến, chủ ngữ là 私.', ['私は先輩にお酒を飲まされました。', '私は先輩にお酒を飲ませられました。', '先輩にお酒を飲まされました。'], '飲む → 飲まされる / 飲ませられる.'),
  Q('shiekiukemi', '課長は私に土曜日も出勤させました。', 'Bị động sai khiến, chủ ngữ là 私.', ['私は課長に土曜日も出勤させられました。', '課長に土曜日も出勤させられました。'], '出勤する → 出勤させられる.'),
  Q('shiekiukemi', 'PMは私に何度もテストをやり直させました。', 'Bị động sai khiến, chủ ngữ là 私.', ['私はPMに何度もテストをやり直させられました。', 'PMに何度もテストをやり直させられました。'], 'やり直す (〜す) → やり直させられる.'),
  Q('shiekiukemi', 'お客様は私に仕様を一から説明させました。', 'Bị động sai khiến, chủ ngữ là 私.', ['私はお客様に仕様を一から説明させられました。', 'お客様に仕様を一から説明させられました。'], '説明する → 説明させられる.'),
  Q('shiekiukemi', '会社は新人に研修レポートを提出させます。', 'Bị động sai khiến, chủ ngữ là 新人.', ['新人は会社に研修レポートを提出させられます。'], '提出する → 提出させられる.'),
  Q('shiekiukemi', '上司は私に会議で発表させました。', 'Bị động sai khiến, chủ ngữ là 私.', ['私は上司に会議で発表させられました。', '上司に会議で発表させられました。'], '発表する → 発表させられる.'),
  Q('shiekiukemi', '先輩は私に全部のログを調べさせました。', 'Bị động sai khiến, chủ ngữ là 私.', ['私は先輩に全部のログを調べさせられました。', '先輩に全部のログを調べさせられました。'], '調べる (nhóm 2) → 調べさせられる (nhóm 2 không có dạng rút gọn).'),
  Q('shiekiukemi', '部長は私たちに残業させました。', 'Bị động sai khiến, chủ ngữ là 私たち.', ['私たちは部長に残業させられました。', '部長に残業させられました。'], '残業する → 残業させられる.'),
  Q('shiekiukemi', 'お客様は私に何度も同じ資料を作らせました。', 'Bị động sai khiến, chủ ngữ là 私.', ['私はお客様に何度も同じ資料を作らされました。', '私はお客様に何度も同じ資料を作らせられました。', 'お客様に何度も同じ資料を作らされました。'], '作る → 作らされる / 作らせられる.'),
  Q('shiekiukemi', 'リーダーは私に新人の面倒を見させました。', 'Bị động sai khiến, chủ ngữ là 私.', ['私はリーダーに新人の面倒を見させられました。', 'リーダーに新人の面倒を見させられました。'], '見る (nhóm 2) → 見させられる.'),
  Q('shiekiukemi', '上司は私に始末書を書かせました。', 'Bị động sai khiến, chủ ngữ là 私.', ['私は上司に始末書を書かされました。', '私は上司に始末書を書かせられました。', '上司に始末書を書かされました。'], '書く → 書かされる. 始末書 = bản tường trình lỗi.'),
  Q('shiekiukemi', '会社は私たちに新しいルールを覚えさせました。', 'Bị động sai khiến, chủ ngữ là 私たち.', ['私たちは会社に新しいルールを覚えさせられました。', '会社に新しいルールを覚えさせられました。'], '覚える → 覚えさせられる.'),
  Q('shiekiukemi', '部長は私を客先まで行かせました。', 'Bị động sai khiến, chủ ngữ là 私.', ['私は部長に客先まで行かされました。', '私は部長に客先まで行かせられました。', '部長に客先まで行かされました。'], '行く → 行かされる / 行かせられる. Câu sai khiến dùng 私を, sang bị động người bắt + に.'),
  Q('shiekiukemi', 'PMは私に週末も作業させました。', 'Bị động sai khiến, chủ ngữ là 私.', ['私はPMに週末も作業させられました。', 'PMに週末も作業させられました。'], '作業する → 作業させられる.'),
  Q('shiekiukemi', 'お客様は私に謝らせました。', 'Bị động sai khiến, chủ ngữ là 私.', ['私はお客様に謝らされました。', '私はお客様に謝らせられました。', 'お客様に謝らされました。'], '謝る → 謝らされる / 謝らせられる.'),
  Q('shiekiukemi', '上司は私に会議の資料をコピーさせました。', 'Bị động sai khiến, chủ ngữ là 私.', ['私は上司に会議の資料をコピーさせられました。', '上司に会議の資料をコピーさせられました。'], 'コピーする → コピーさせられる.'),
  Q('shiekiukemi', '私はリーダーに議事録を取らされました。', 'Ngược lại: đổi sang câu sai khiến, chủ ngữ là リーダー.', ['リーダーは私に議事録を取らせました。', 'リーダーが私に議事録を取らせました。'], '取らされる ← 取らせる. Người bắt (リーダー) thành chủ ngữ, người bị bắt + に.'),
];

/** Vietnamese meaning of each model answer, same order as ITEMS. */
const VI = [
  'Tôi được trưởng nhóm khen.',
  'Tôi bị khách hàng chỉ ra lỗi trong tài liệu thiết kế.',
  'Tôi được trưởng phòng nhờ một việc gấp.',
  'Tháng sau hệ thống mới sẽ được đưa vào sử dụng.',
  'Dữ liệu test đã bị xoá.',
  'Đồng nghiệp nghỉ đột xuất, tôi gặp khó khăn.',
  'Chúng tôi bị khách đổi spec nhiều lần.',
  'Tôi bị đàn em tự ý sửa code.',
  'Thư viện này được nhiều công ty sử dụng.',
  'Vấn đề này đã được đưa ra bàn trong cuộc họp.',
  'Tài liệu thiết kế này do anh Yamada soạn.',
  'Chức năng này được người dùng sử dụng nhiều.',
  'Bản sao lưu được tạo tự động mỗi đêm.',
  'Tôi bị khách hỏi về tiến độ.',
  'Tôi được PM chọn làm người review.',
  'Tôi được đàn anh rủ đi nhậu.',
  'Lỗi này sẽ được sửa ở phiên bản tiếp theo.',
  'Lỗi đã được công cụ giám sát phát hiện.',
  'Lời giải thích của tôi bị khách hiểu nhầm.',
  'Tôi bị sếp nhắc: "Báo cáo sớm hơn đi".',
  'Tôi đọc được spec tiếng Nhật.',
  'Bạn sửa được bug này trước ngày mai không?',
  'Tôi không dự được cuộc họp tuần sau.',
  'Dùng công cụ này thì xem log dễ dàng.',
  'Tôi làm xong test được trước thứ Sáu.',
  'Tôi đến được lúc 7 giờ sáng.',
  'Người mới cũng nhớ được quy trình này.',
  'Hôm nay tôi không làm thêm giờ được.',
  'Server này cho tối đa 1000 người kết nối cùng lúc.',
  'Không có VPN thì không vào được hệ thống nội bộ.',
  'Có xem được dữ liệu trên production không?',
  'Tôi không nói được tiếng Trung.',
  'Nếu là tuần sau thì tôi sắp xếp được thời gian họp.',
  'Màn hình này cho upload tối đa 3 file.',
  'Với số công hiện tại, không làm hết được tất cả chức năng.',
  'Không có thời gian nên tôi đã không đọc hết được tài liệu.',
  'Có thể tham gia họp online từ phòng này.',
  'Nếu là buổi chiều thì tôi nghe máy ngay được.',
  'Lỗi này không tái hiện được.',
  'Khi máy tính mới về, tôi bắt đầu làm ngay được.',
  'Tôi giao cho người mới viết test case.',
  'Tôi cử cấp dưới đến chỗ khách.',
  'Leader bắt thành viên báo cáo tiến độ mỗi sáng.',
  'Trưởng nhóm đã bảo người mới viết biên bản họp.',
  'Tôi đã cho đàn em về trước.',
  'PM đã cho đội phát triển sửa bug.',
  'Trưởng phòng đã bắt thành viên làm thêm giờ.',
  'Tôi giao chức năng này cho đàn em phụ trách.',
  'Leader để người mới tự do nêu ý kiến.',
  'Chúng tôi sẽ hoàn thành thiết kế trước tuần sau.',
  'Chúng tôi sẽ đưa nội dung sửa lên production.',
  'Tôi đã để khách phải chờ.',
  'Tôi đã làm khách lo lắng.',
  'Xin hãy để tôi phụ trách việc này.',
  'Cho tôi suy nghĩ một chút.',
  'Hôm nay tôi xin phép về sớm.',
  'Cho phép tôi trình bày.',
  'Ngày mai cho tôi xin nghỉ được không ạ?',
  'Sau khi xem tài liệu, tôi xin phép trả lời.',
  'Tôi cho các thành viên dùng thử công cụ mới.',
  'Tôi bị trưởng phòng bắt viết lại báo cáo.',
  'Ngày nào tôi cũng bị sếp bắt viết báo cáo ngày.',
  'Chúng tôi bị khách bắt chờ 1 tiếng.',
  'Tôi bị đàn anh ép uống rượu.',
  'Tôi bị trưởng nhóm bắt đi làm cả thứ Bảy.',
  'Tôi bị PM bắt làm lại test nhiều lần.',
  'Tôi bị khách bắt giải thích spec lại từ đầu.',
  'Người mới bị công ty bắt nộp báo cáo đào tạo.',
  'Tôi bị sếp bắt thuyết trình trong cuộc họp.',
  'Tôi bị đàn anh bắt kiểm tra toàn bộ log.',
  'Chúng tôi bị trưởng phòng bắt làm thêm giờ.',
  'Tôi bị khách bắt làm đi làm lại cùng một tài liệu.',
  'Tôi bị leader bắt kèm người mới.',
  'Tôi bị sếp bắt viết bản tường trình.',
  'Chúng tôi bị công ty bắt học thuộc quy định mới.',
  'Tôi bị trưởng phòng bắt đến tận chỗ khách.',
  'Tôi bị PM bắt làm cả cuối tuần.',
  'Tôi bị khách bắt xin lỗi.',
  'Tôi bị sếp bắt photo tài liệu họp.',
  'Leader đã bắt tôi ghi biên bản họp.',
];

export const TRANSFORM: TransformQ[] = ITEMS.map((q, i) => ({ ...q, vi: VI[i] ?? '' }));
