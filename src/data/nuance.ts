/** "Chọn sắc thái": all options are grammatical (or nearly), only one fits the situation (who you talk to, who is at fault). */

export type NuanceGroup = 'blame' | 'honor' | 'permit' | 'able';

export const GROUP_LABEL: Record<NuanceGroup, string> = {
  blame: 'Bị động vs tự động từ',
  honor: 'Tôn kính vs bị động',
  permit: 'Áp đặt vs xin phép',
  able: 'Chắc chắn vs dè dặt',
};

export const RULES: { group: NuanceGroup; rule: string }[] = [
  { group: 'blame', rule: 'Báo sự việc cho khách / sếp: dùng tự động từ hoặc danh từ + になる (仕様が変更になりました, 障害が発生しました). Bị động có nêu người gây ra (お客様に変えられた) nghe như than phiền, đổ lỗi — chỉ nói trong nội bộ thân.' },
  { group: 'honor', rule: '〜られる vừa là bị động vừa là tôn kính: phân biệt bằng trợ từ (部長が確認された = tôn kính; 部長に確認された = bị động). Không dùng tôn kính cho mình và người công ty mình khi nói với khách. Muốn rõ ràng thì dùng お〜になる / ご覧になる.' },
  { group: 'permit', rule: 'Việc của mình / hệ thống: 〜させます = cam kết chủ động. Việc mình làm trước khách: 〜させていただきます. Với đồng nghiệp ngang hàng: nhờ bằng 〜てもらえますか, không dùng sai khiến. Đừng gắn させていただく vào mọi câu nội bộ.' },
  { group: 'able', rule: 'Chắc chắn: 〜できます. Còn phụ thuộc điều kiện: 〜できそうです / 〜見込みです / 〜可能性があります. Từ chối khách: 〜いたしかねます. Tránh dạng bỏ ら (来れる, 見れる) trong công việc.' },
];

export interface NuanceQ {
  group: NuanceGroup;
  situation: string;
  options: string[];
  answer: number;
  explain: string;
  /** meaning of the right sentence */
  vi: string;
}

const N = (group: NuanceGroup, situation: string, options: string[], explain: string) => ({ group, situation, options, answer: 0, explain });

/** The right option is always first here; the quiz shuffles. */
const ITEMS = [
  // ---- bị động (đổ lỗi) vs tự động từ (khách quan) ----
  N('blame', 'Họp với khách: báo là spec đã thay đổi (do chính khách yêu cầu tuần trước).', ['仕様が変更になりました。', 'お客様に仕様を変更されました。', '仕様を変えられました。'], 'Báo khách quan bằng 変更になりました. Bị động có お客様に nghe như trách khách đã đổi spec.'),
  N('blame', 'Mail cho khách: báo sự cố vừa xảy ra trên production.', ['本番環境で障害が発生しました。', '本番環境で障害を起こされました。', '本番環境で障害を発生されました。'], '発生する là tự động từ → 障害が発生しました. 起こされました = bị ai đó gây ra (đổ lỗi); 発生される không tự nhiên.'),
  N('blame', 'Xin lỗi khách vì release bị trễ do phía mình kiểm tra thiếu.', ['弊社の確認不足により、リリースが遅れてしまいました。申し訳ございません。', 'テストチームにリリースを遅らされました。申し訳ございません。', 'リリースが遅らされました。申し訳ございません。'], 'Nhận trách nhiệm + tự động từ 遅れる. Bị động 遅らされた đẩy lỗi sang người khác, mất uy tín trước khách.'),
  N('blame', 'Giờ nghỉ, than với đồng nghiệp thân: khách lại đổi spec lần nữa.', ['またお客様に仕様を変えられたよ。', 'また仕様が変更になりました。', 'またお客様が仕様を変更されました。'], 'Nội bộ thân, muốn than → bị động gây phiền 変えられた là tự nhiên. Hai câu kia là giọng báo cáo / kính ngữ, không hợp lúc than.'),
  N('blame', 'Báo cáo sếp: phát hiện dữ liệu test đã bị xoá, chưa biết ai xoá.', ['テストデータが削除されていました。', '誰かにテストデータを消されました。', 'テストデータを削除しました。'], 'Bị động không nêu người làm vẫn khách quan. Nêu 誰かに nghe như đang trách; 削除しました nghe như chính mình xoá.'),
  N('blame', 'Mail cho khách: lỗi đã sửa xong.', ['不具合の修正が完了しました。', '不具合が直されました。', '不具合を直させました。'], 'Danh từ hoá + 完了しました là cách báo chuẩn. 直されました mơ hồ ai sửa; 直させました = bắt người khác sửa.'),
  N('blame', 'Sếp hỏi vì sao trễ thiết kế. Thực tế khách sửa yêu cầu nhiều lần.', ['要件の変更が重なり、設計書の修正に時間がかかってしまいました。', 'お客様に何度も設計書を直させられて遅れました。', '設計書が直されて遅れました。'], 'Nêu sự việc khách quan (要件の変更が重なり) + nhận phần mình. Bị động sai khiến nghe như đổ hết cho khách.'),
  N('blame', 'Mail cho khách: server đang dừng để bảo trì.', ['メンテナンスのため、サーバーが停止しております。', 'メンテナンスのため、サーバーを停止されております。', 'メンテナンスのため、サーバーが停止させられております。'], 'Trạng thái hệ thống → tự động từ 停止しております. Hai câu kia nghe như có ai đó (hoặc khách) dừng server.'),

  // ---- tôn kính vs bị động (cùng 〜られる) ----
  N('honor', 'Nói kính trọng: Trưởng phòng (bên khách) đã xác nhận tài liệu.', ['部長が資料を確認されました。', '部長に資料を確認されました。', '部長が資料を確認させました。'], '部長が + 確認された = tôn kính. 部長に + 確認された = (mình) bị trưởng phòng kiểm tra.'),
  N('honor', 'Kể lại: mình bị trưởng phòng chỉ ra lỗi sai.', ['部長に誤りを指摘されました。', '部長が誤りを指摘されました。', '部長に誤りを指摘させました。'], 'Mình là người chịu → bị động, người chỉ ra + に. 部長が指摘された là kính ngữ: trưởng phòng chỉ ra (không nói ai bị).'),
  N('honor', 'Nói với đồng nghiệp: khách tuần sau sẽ đến (kính ngữ).', ['お客様が来週来られる予定です。', 'お客様に来週来られる予定です。', 'お客様を来週来させる予定です。'], 'Khách + が + 来られる = tôn kính. お客様に来られる = bị khách đến (phiền). 来させる = bắt khách đến.'),
  N('honor', 'Muốn nói kính ngữ mà không bị hiểu nhầm là bị động: trưởng phòng đã xem tài liệu.', ['部長が資料をご覧になりました。', '部長に資料を見られました。', '部長が資料を見させました。'], 'ご覧になる / お〜になる không bao giờ bị nhầm với bị động, kính hơn 〜られる.'),
  N('honor', 'Họp nội bộ: báo là code mình bị chỉ ra lỗi khi review.', ['レビューで指摘されました。', 'レビューで指摘しました。', 'レビューで指摘させました。'], 'Mình là người bị chỉ ra → bị động. 指摘しました = mình chỉ ra lỗi của người khác.'),
  N('honor', 'Khách hỏi ai đã kiểm tra, người đó là bạn.', ['私が確認いたしました。', '私が確認されました。', '私に確認されました。'], 'Không dùng tôn kính cho bản thân. Việc mình làm → khiêm nhường 確認いたしました.'),
  N('honor', 'Khách gọi tìm trưởng phòng Tanaka của công ty mình, anh ấy đã về.', ['申し訳ございません、田中はすでに退社いたしました。', '田中課長はもう帰られました。', '田中課長にもう帰られました。'], 'Nói với khách về người công ty mình: bỏ chức danh, không kính ngữ, dùng khiêm nhường (退社いたしました).'),
  N('honor', 'Nói với khách: anh Tanaka (bên khách) vừa giải thích xong phần này.', ['先ほど田中様がご説明くださいました。', '先ほど田中様に説明されました。', '先ほど田中様が説明させました。'], 'Người bên khách làm cho mình → ご説明くださいました. 田中様に説明された là bị động (nghe như bị giảng giải).'),

  // ---- sai khiến áp đặt vs xin phép ----
  N('permit', 'Họp với khách: bạn sẽ chia sẻ tiến độ.', ['私から進捗を共有させていただきます。', '私に進捗を共有させます。', '進捗を共有させられます。'], 'Việc mình làm trước khách → 〜させていただきます (xin phép được làm).'),
  N('permit', 'Nhờ đồng nghiệp ngang hàng xem lại test case.', ['このテストケース、確認してもらえますか。', 'このテストケースを確認させます。', 'このテストケースを確認させていただきます。'], 'Nhờ người ngang hàng → 〜てもらえますか. 確認させます = ra lệnh / bắt người khác làm; させていただきます = mình sẽ kiểm tra.'),
  N('permit', 'Báo sếp, chắc chắn: hôm nay mình sẽ cho batch chạy xong.', ['今日中にバッチ処理を完了させます。', '今日中にバッチ処理が完了させられます。', '今日中にバッチ処理を完了させていただきます。'], 'Việc của hệ thống, mình chịu trách nhiệm → 完了させます nghe dứt khoát. させていただく ở đây thừa, nghe vòng vo.'),
  N('permit', 'Xin sếp cho nghỉ ngày mai.', ['明日、休ませていただけないでしょうか。', '明日、休ませます。', '明日、休まれます。'], 'Xin phép → 休ませていただけないでしょうか. 休ませます = cho người khác nghỉ; 休まれます = kính ngữ / bị động.'),
  N('permit', 'Trả lời khách: sẽ sửa những điểm khách chỉ ra.', ['ご指摘の点を修正させていただきます。', 'ご指摘の点を修正させます。', 'ご指摘の点を修正させられます。'], 'Trước khách: させていただきます. 修正させます nghe như sai người khác sửa; させられます = bị bắt sửa (than).'),
  N('permit', 'Chat nội bộ với đồng nghiệp: mình đã gửi file rồi.', ['ファイルを送りました。', 'ファイルを送らせていただきました。', 'ファイルを送らせました。'], 'Nội bộ, việc bình thường → 送りました là đủ. Lạm dụng させていただく với đồng nghiệp nghe khách sáo, xa cách.'),
  N('permit', 'Vào họp muộn, khách đã đợi.', ['お待たせして申し訳ございません。', 'お待たれして申し訳ございません。', '待たされて申し訳ございません。'], 'Mình làm khách chờ → sai khiến お待たせする. 待たされて = mình bị bắt chờ (ngược nghĩa).'),
  N('permit', 'Mở đầu họp với khách, bạn làm MC.', ['本日の進行を務めさせていただきます、グエンです。', '本日の進行を務めさせます、グエンです。', '本日の進行を務められます、グエンです。'], 'Câu mở đầu cố định: 進行を務めさせていただきます.'),

  // ---- khả năng: chắc chắn vs dè dặt ----
  N('able', 'Sếp hỏi có xong trước thứ Sáu không. Bạn đã làm xong 90%, chắc chắn.', ['はい、金曜日までに完了できます。', '金曜日までに完了できるかもしれません。', '金曜日までに完了されます。'], 'Chắc chắn → できます. かもしれません làm sếp lo; 完了されます là bị động / kính ngữ.'),
  N('able', 'Sếp hỏi có xong trước thứ Sáu không. Còn chờ khách trả lời 1 câu hỏi spec.', ['ご回答次第ですが、金曜日までに完了できそうです。', '金曜日までに完了できます。', '金曜日までに完了されそうです。'], 'Còn điều kiện → nêu điều kiện + できそうです. Hứa chắc できます rồi trễ thì mất uy tín.'),
  N('able', 'Khách nhờ một việc mà hệ thống hiện tại không làm được.', ['申し訳ございませんが、現行の仕組みではご対応いたしかねます。', 'できません。', '対応されません。'], 'Từ chối khách lịch sự → 〜いたしかねます. できません quá thẳng.'),
  N('able', 'Hỏi khách có tham dự họp ngày mai được không.', ['明日の会議にご出席いただけますでしょうか。', '明日の会議に出られますか。', '明日の会議に出れますか。'], 'Với khách → ご出席いただけますでしょうか. 出られますか hợp đồng nghiệp; 出れますか là văn nói bỏ ら.'),
  N('able', 'Báo sếp: theo tốc độ hiện tại, có rủi ro không kịp release cuối tháng.', ['このペースだと、月末のリリースに間に合わない可能性があります。', '月末のリリースに間に合えません。', '月末のリリースに間に合いません。'], 'Rủi ro, chưa chắc → 可能性があります. 間に合う không có thể khả năng (間に合えない sai); 間に合いません nghe như đã chắc chắn trễ.'),
  N('able', 'Đồng nghiệp hỏi chiều nay bạn có rảnh không.', ['15時以降なら時間が取れます。', '15時以降なら時間を取られます。', '15時以降なら時間が取らせます。'], '時間が取れる = sắp xếp được thời gian. 時間を取られる = bị chiếm thời gian.'),
  N('able', 'Họp: nói ngày mai bạn có thể đến lúc 9 giờ.', ['明日は9時に来られます。', '明日は9時に来れます。', '明日は9時に来させます。'], 'Trong công việc dùng 来られます; 来れます (bỏ ら) là văn nói.'),
  N('able', 'Khách hỏi bao giờ deploy lên staging được. Dự kiến trong hôm nay, chưa chắc 100%.', ['本日中にステージング環境へデプロイできる見込みです。', '本日中にステージング環境へデプロイされます。', '本日中にステージング環境へデプロイできるかもしれないです。'], '見込みです = dự kiến, chuyên nghiệp hơn かもしれない. デプロイされます nói như việc chắc chắn, của ai khác.'),
];

/** Meaning of the right sentence, same order as ITEMS. */
const VI = [
  'Spec đã được thay đổi.',
  'Đã xảy ra sự cố trên môi trường production.',
  'Do phía công ty chúng tôi kiểm tra chưa đủ nên release đã bị trễ. Chúng tôi thành thật xin lỗi.',
  'Lại bị khách đổi spec nữa rồi.',
  'Dữ liệu test đã bị xoá.',
  'Đã sửa xong lỗi.',
  'Do yêu cầu thay đổi nhiều lần nên việc sửa tài liệu thiết kế mất nhiều thời gian.',
  'Server đang tạm dừng để bảo trì.',
  'Trưởng phòng đã xác nhận tài liệu. (kính ngữ)',
  'Tôi bị trưởng phòng chỉ ra lỗi sai.',
  'Khách dự kiến sẽ đến vào tuần sau. (kính ngữ)',
  'Trưởng phòng đã xem tài liệu. (kính ngữ)',
  'Tôi bị chỉ ra lỗi khi review.',
  'Tôi đã kiểm tra ạ. (khiêm nhường)',
  'Rất xin lỗi, anh Tanaka đã về rồi ạ.',
  'Vừa rồi anh Tanaka đã giải thích cho chúng tôi. (kính ngữ)',
  'Tôi xin phép chia sẻ tiến độ.',
  'Bạn kiểm tra giúp mình test case này được không?',
  'Trong hôm nay tôi sẽ cho batch chạy xong.',
  'Ngày mai cho tôi xin nghỉ được không ạ?',
  'Chúng tôi xin phép sửa những điểm anh/chị đã chỉ ra.',
  'Mình đã gửi file rồi.',
  'Xin lỗi vì đã để anh/chị phải chờ.',
  'Tôi là Nguyễn, xin phép được điều hành buổi họp hôm nay.',
  'Vâng, tôi có thể hoàn thành trước thứ Sáu.',
  'Còn tuỳ vào câu trả lời của anh/chị, nhưng có vẻ sẽ xong được trước thứ Sáu.',
  'Rất xin lỗi, với hệ thống hiện tại chúng tôi khó có thể đáp ứng được ạ.',
  'Anh/chị có thể tham dự cuộc họp ngày mai không ạ?',
  'Với tốc độ này, có khả năng không kịp release cuối tháng.',
  'Từ 15 giờ trở đi thì mình sắp xếp được thời gian.',
  'Ngày mai tôi có thể đến lúc 9 giờ.',
  'Dự kiến trong hôm nay có thể deploy lên môi trường staging.',
];

export const NUANCE: NuanceQ[] = ITEMS.map((q, i) => ({ ...q, vi: VI[i] ?? '' }));
