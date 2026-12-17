/** Lesson "が / を · られる / させる" — static content (not from the Excel, so re-importing never drops it). */

export const FORMS: { form: string; meaning: string; examples: { jp: string; vi: string }[]; note?: string }[] = [
  {
    form: 'られる — bị động',
    meaning: 'Bị / được làm. Vật bị tác động đi với が, người gây ra đi với に.',
    examples: [
      { jp: '仕様が変更されました。', vi: 'Spec đã bị thay đổi.' },
      { jp: 'お客様に設計書のミスを指摘されました。', vi: 'Bị khách chỉ ra lỗi trong tài liệu thiết kế.' },
    ],
  },
  {
    form: 'られる — khả năng',
    meaning: 'Làm được. Đối tượng thường đi với が.',
    examples: [
      { jp: '日本語が話せるメンバーが二人います。', vi: 'Có 2 thành viên nói được tiếng Nhật.' },
      { jp: '来週までに対応できます。', vi: 'Có thể xử lý trước tuần sau.' },
    ],
  },
  {
    form: 'られる — tôn kính',
    meaning: 'Hành động của người trên (nhẹ hơn お〜になる).',
    examples: [{ jp: '部長が明日来られます。', vi: 'Trưởng phòng ngày mai sẽ đến.' }],
  },
  {
    form: 'させる — sai khiến',
    meaning: 'Bắt / cho ai làm, hoặc làm cho một việc xảy ra. Vật bị tác động đi với を.',
    examples: [
      { jp: '新人にテストケースを作らせます。', vi: 'Cho người mới viết test case.' },
      { jp: '来週までに設計を完了させる必要があります。', vi: 'Cần làm cho thiết kế xong trước tuần sau.' },
      { jp: '修正内容を本番環境に反映させます。', vi: 'Đưa nội dung sửa lên môi trường production.' },
    ],
    note: 'Động từ gốc có tân ngữ (vd 資料を作る) → người bị sai đi với に. Không có tân ngữ (行く) → người đi với を: 新人を客先に行かせる.',
  },
  {
    form: 'させていただく — xin phép mình làm',
    meaning: 'Khiêm nhường: tôi xin phép được làm. Dùng nhiều với khách, nhưng đừng lạm dụng.',
    examples: [
      { jp: '本件について、こちらで確認させていただきます。', vi: 'Về việc này, cho phép bên tôi xác nhận.' },
      { jp: '本日は早めに失礼させていただきます。', vi: 'Hôm nay tôi xin phép về sớm.' },
    ],
  },
  {
    form: 'させられる — bị bắt làm',
    meaning: 'Bị ép làm, thường mang ý than. Không dùng khi nói với khách.',
    examples: [{ jp: '急な仕様変更で、週末も作業させられました。', vi: 'Vì spec đổi gấp nên cuối tuần cũng bị bắt làm.' }],
  },
];

/** 自動詞 (tự xảy ra → が) / 他動詞 (có người làm → を), IT context. */
export const PAIRS: { intr: string; tr: string; intrEx: string; trEx: string; vi: string }[] = [
  { intr: '発生する', tr: '発生させる', intrEx: '不具合が発生する', trEx: '（意図的に）エラーを発生させる', vi: 'phát sinh' },
  { intr: '完了する', tr: '完了させる / 完了する', intrEx: '設計が完了する', trEx: '設計を完了させる', vi: 'hoàn thành' },
  { intr: '反映される', tr: '反映する / 反映させる', intrEx: '変更が反映される', trEx: '変更を本番に反映する', vi: 'phản ánh, áp dụng' },
  { intr: '決まる', tr: '決める', intrEx: 'リリース日が決まる', trEx: 'リリース日を決める', vi: 'quyết định' },
  { intr: '変わる', tr: '変える', intrEx: '仕様が変わる', trEx: '仕様を変える', vi: 'thay đổi' },
  { intr: '止まる', tr: '止める', intrEx: 'サーバーが止まる', trEx: 'サーバーを止める', vi: 'dừng' },
  { intr: '始まる', tr: '始める', intrEx: 'テストが始まる', trEx: 'テストを始める', vi: 'bắt đầu' },
  { intr: '終わる', tr: '終える', intrEx: '作業が終わる', trEx: '作業を終える', vi: 'kết thúc' },
  { intr: '直る', tr: '直す', intrEx: 'バグが直る', trEx: 'バグを直す', vi: 'sửa (lỗi)' },
  { intr: '遅れる', tr: '遅らせる', intrEx: 'リリースが遅れる', trEx: 'リリースを遅らせる', vi: 'chậm / lùi' },
  { intr: '増える', tr: '増やす', intrEx: '工数が増える', trEx: '人員を増やす', vi: 'tăng' },
  { intr: '減る', tr: '減らす', intrEx: 'エラーが減る', trEx: '工数を減らす', vi: 'giảm' },
  { intr: '残る', tr: '残す', intrEx: '課題が残る', trEx: 'ログを残す', vi: 'còn lại / để lại' },
  { intr: '揃う', tr: '揃える', intrEx: '資料が揃う', trEx: '項目名を揃える', vi: 'đủ / thống nhất' },
  { intr: '届く', tr: '届ける', intrEx: 'メールが届く', trEx: '資料を届ける', vi: 'đến / gửi tới' },
  { intr: '上がる', tr: '上げる', intrEx: '品質が上がる', trEx: '優先度を上げる', vi: 'tăng lên / nâng' },
  { intr: '下がる', tr: '下げる', intrEx: '性能が下がる', trEx: '優先度を下げる', vi: 'giảm xuống / hạ' },
];

export interface GrammarQ {
  /** sentence with （　） for the blank */
  q: string;
  options: string[];
  answer: number;
  explain: string;
  /** meaning of the completed sentence */
  vi: string;
}

const QUIZ_ITEMS = [
  { q: '本番環境で不具合（　）発生しました。', options: ['が', 'を', 'に'], answer: 0, explain: '発生する là tự động từ (tự xảy ra) → chủ thể đi với が.' },
  { q: '担当者が不具合（　）修正しました。', options: ['が', 'を', 'に'], answer: 1, explain: '修正する là tha động từ, 不具合 là đối tượng bị sửa → を.' },
  { q: '仕様がお客様（　）変更されました。', options: ['に', 'を', 'が'], answer: 0, explain: 'Câu bị động: người gây ra hành động đi với に.' },
  { q: 'リリース日（　）まだ決まっていません。', options: ['が', 'を', 'で'], answer: 0, explain: '決まる là tự động từ → が. Nếu dùng を thì phải là 決める.' },
  { q: '来週の会議で日程（　）決めましょう。', options: ['が', 'を', 'に'], answer: 1, explain: '決める là tha động từ (có người quyết) → を.' },
  { q: '新人（　）テストケースを作らせます。', options: ['に', 'が', 'で'], answer: 0, explain: 'させる với động từ đã có tân ngữ (テストケースを) → người bị sai đi với に.' },
  { q: '修正（　）反映されるまで少しお待ちください。', options: ['が', 'を', 'に'], answer: 0, explain: '反映される là bị động / tự xảy ra → が.' },
  { q: '修正内容（　）本番環境に反映させます。', options: ['を', 'が', 'で'], answer: 0, explain: 'させる: mình làm cho việc phản ánh xảy ra, vật bị tác động → を.' },
  { q: 'サーバー（　）止まっています。', options: ['が', 'を', 'に'], answer: 0, explain: '止まる là tự động từ → が.' },
  { q: 'メンテナンスのため、サーバー（　）止めます。', options: ['が', 'を', 'に'], answer: 1, explain: '止める là tha động từ → を.' },
  { q: '日本語（　）話せるメンバーが二人います。', options: ['が', 'に', 'で'], answer: 0, explain: 'Thể khả năng: đối tượng thường đi với が (を cũng gặp nhưng が chuẩn hơn).' },
  { q: 'お客様（　）設計書のミスを指摘されました。', options: ['に', 'が', 'で'], answer: 0, explain: 'Bị động: người chỉ ra (お客様) đi với に; mình là người bị chỉ ra.' },
  { q: '課題（　）まだ三つ残っています。', options: ['が', 'を', 'に'], answer: 0, explain: '残る là tự động từ → が.' },
  { q: '作業ログ（　）必ず残してください。', options: ['が', 'を', 'に'], answer: 1, explain: '残す là tha động từ → を.' },
  { q: '来週までに設計を（　）必要があります。', options: ['完了させる', '完了される', '完了させられる'], answer: 0, explain: 'Mình chủ động làm cho thiết kế xong, đối tượng を → 完了させる.' },
  { q: '昨日のリリースで障害が（　）。', options: ['発生しました', '発生させました', '発生されました'], answer: 0, explain: 'Sự cố tự xảy ra → 発生しました. 発生させました nghe như cố tình gây ra.' },
  { q: '本件について、こちらで確認（　）。', options: ['させていただきます', 'させられます', 'されます'], answer: 0, explain: 'Nói với khách về việc mình làm → khiêm nhường させていただきます.' },
  { q: '仕様書はお客様によって先週（　）。', options: ['修正されました', '修正させました', '修正させられました'], answer: 0, explain: 'Tài liệu bị (khách) sửa → bị động 修正されました.' },
  { q: '急な仕様変更で、週末も作業（　）。（社内の愚痴）', options: ['させられました', 'させました', 'されました'], answer: 0, explain: 'Bị bắt làm (than thở trong nội bộ) → させられました.' },
  { q: '工数が足りないので、リーダーがメンバーを二人（　）。', options: ['増やしました', '増えました', '増やされました'], answer: 0, explain: 'メンバーを → tha động từ 増やす.' },
  { q: '来週から新しいフェーズが（　）。', options: ['始まります', '始めます', '始めさせます'], answer: 0, explain: 'フェーズが → tự động từ 始まる.' },
  { q: '新人に議事録を（　）ことにしました。', options: ['書かせる', '書かれる', '書かせられる'], answer: 0, explain: 'Cho / bảo người mới viết → sai khiến 書かせる.' },
  { q: '前工程の遅延で、リリースが一週間（　）。', options: ['遅れます', '遅らせます', '遅らされます'], answer: 0, explain: 'リリースが → tự động từ 遅れる (tự bị chậm).' },
  { q: '品質を優先して、リリースを一週間（　）。', options: ['遅らせます', '遅れます', '遅らされます'], answer: 0, explain: 'リリースを, mình chủ động lùi → 遅らせる.' },
  { q: 'テスト環境に資料（　）揃っています。', options: ['が', 'を', 'に'], answer: 0, explain: '揃う là tự động từ → が.' },
];

/** Meaning of the completed sentence, same order as QUIZ_ITEMS. */
const QUIZ_VI = [
  'Đã xảy ra lỗi trên môi trường production.',
  'Người phụ trách đã sửa lỗi.',
  'Spec đã bị khách thay đổi.',
  'Ngày release vẫn chưa được quyết định.',
  'Hãy quyết định lịch trình trong cuộc họp tuần sau.',
  'Tôi sẽ cho người mới viết test case.',
  'Vui lòng chờ một chút cho đến khi bản sửa được phản ánh.',
  'Tôi sẽ đưa nội dung sửa lên môi trường production.',
  'Server đang dừng.',
  'Tôi sẽ dừng server để bảo trì.',
  'Có hai thành viên nói được tiếng Nhật.',
  'Tôi bị khách chỉ ra lỗi trong tài liệu thiết kế.',
  'Vẫn còn lại ba vấn đề.',
  'Nhất định phải lưu lại log thao tác.',
  'Cần hoàn thành thiết kế trước tuần sau.',
  'Đã xảy ra sự cố trong lần release hôm qua.',
  'Về việc này, phía chúng tôi xin phép kiểm tra.',
  'Tài liệu spec đã được khách sửa vào tuần trước.',
  'Vì spec thay đổi gấp, tôi bị bắt làm việc cả cuối tuần. (than trong nội bộ)',
  'Vì thiếu nhân lực nên trưởng nhóm đã tăng thêm hai thành viên.',
  'Giai đoạn mới sẽ bắt đầu từ tuần sau.',
  'Tôi đã quyết định cho người mới viết biên bản họp.',
  'Do công đoạn trước bị chậm nên release sẽ trễ một tuần.',
  'Tôi sẽ lùi release một tuần để ưu tiên chất lượng.',
  'Tài liệu đã có đủ trên môi trường test.',
];

export const QUIZ: GrammarQ[] = QUIZ_ITEMS.map((q, i) => ({ ...q, vi: QUIZ_VI[i] ?? '' }));

/** Fill the blank with an option. */
export const fill = (q: string, opt: string) => q.replace('（　）', opt);
