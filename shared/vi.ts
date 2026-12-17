const MARK = /[àáãảạăằắẵẳặâầấẫẩậđèéẽẻẹêềếễểệìíĩỉịòóõỏọôồốỗổộơờớỡởợùúũủụưừứữửựỳýỹỷỵ]/i;
/** A meaning the learner can read: has Vietnamese diacritics. Imported Excel rows may hold English ("bug") or the reading here. */
export const hasVi = (meaning: string | null | undefined): meaning is string => !!meaning && MARK.test(meaning.normalize('NFC'));
