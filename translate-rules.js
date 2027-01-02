const X = (s) => `<x>${s}</x>`;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ───────── 수동 단어장: 오역 보이면 여기 추가 [한국어, 일본어] ─────────
const fs = require('fs');
const path = require('path');
const TERMS_FILE = path.join(__dirname, 'terms.json');
const TERM_PAIRS = [];
let TERMS = [];
function loadTerms() {
  try { TERMS = JSON.parse(fs.readFileSync(TERMS_FILE, 'utf8')); }
  catch { TERMS = [{ from: '섹시상', to: 'セクシーさん' }, { from: 'セクシーさん', to: '섹시상' }]; saveTerms(); }
}
function saveTerms() { fs.writeFileSync(TERMS_FILE, JSON.stringify(TERMS, null, 1)); }
function upsertTerm(from, to, by) {
  TERMS = TERMS.filter((t) => t.from !== from);
  TERMS.push({ from, to, by });
}
loadTerms();
const KO_ONLY = [
  [/(?<![가-힣])용살자/g, '竜殺し'], // YONGSALJA: 칭호를 DeepL이 ドラゴンキラー/勇者로 (2건)
  [/(?<![가-힣])강화(?=[\s.~!?]*$|도 *(?:있|하|해|필요|안|좀))/g, '強化'], // GANGHWA: DeepL 江華(島) (2건)
  [/(?<=[0-9만천백]) *칸(?=이|은|을|도|씩|정도|까지|만|[^가-힣]|$)/g, 'マス'], // KAN: 1만칸의 칸이 한글로 남음 (2건)
  [/(?<![가-힣])(?:개(?:쳐)?)?도랏맨/g, '頭おかしい'], [/(?<![가-힣])꺼드럭/g, 'イキり'], // DORATMAN, KKEODEUREOK: DeepL ドラットマン/クソ野郎, クドゥルク/ガタガタ (각 2건)
  [/(?<![가-힣])딸랑구/g, '娘'], // TTALLANG: 딸 애칭 딸랑구를 DeepL이 チャランゴ/チャラチャラ로 (2건)
  [/(?<![가-힣])밸패/g, 'バランス調整'], // BALPAE: 밸런스 패치를 DeepL이 バフ/バール로 (2건)
  [/(?<![가-힣])(?:바이)?바이[용욤](?![가-힣])/g, 'バイバイ'], // BAIYONG: 바이용/바이바이용을 DeepL이 バイヨン/バイバイ用으로 (2건)
  [/(?<![가-힣])고인물(?![가-힣]{2})/g, '古参'], [/(?<![가-힣])고인 *사람들?/g, '古参の人'], // GOINMUL: 오래 한 사람을 DeepL이 停滞した水/亡くなった人으로 (2건)
  [/(?<![가-힣])[시신]련의 *회당/g, '試練の間'], // SIRYEON: 마크 시련의 회당을 DeepL이 試練の会堂으로 (2건)
  [/(?<![가-힣])보호(?= *[1-5](?![0-9])|랑 *내구)/g, 'ダメージ軽減'], [/(?<![가-힣])가시(?= *[1-3](?![0-9]))/g, 'トゲ'], // BOHO: 마크 인챈트 보호4/가시2를 DeepL이 防御/攻撃力으로 (3건)
  [/(?<![가-힣/])친구 ?이동(?![가-힣])/g, '友達のところへ移動'], // CHINGU_IDONG: DeepL 友達の移動/友達と行こう (2건)
  [/(?<=^\s*)님아\s*(?=[^\s])/gm, 'ねえ、'], [/(?<=^\s*)님아(?=\s*$)/gm, 'ねえ'], // NIMA: 부르는 말 님아를 DeepL이 君よ/君으로 (2건)
  [/(?<=^\s*(?:(?:네|넵|그럼|조심히|안녕히|얼른|먼저)\s*)*)들어가세[요용여](?=[\s.~!～]*$)/g, 'お疲れ様でした'], // DEUREOGASEYO: 작별 인사 들어가세요를 DeepL이 どうぞお入りください로 (2건)
  [/(?<![가-힣])(?:우파루파|아홀로틀)/g, 'ウーパールーパー'], // AXOLOTL: DeepL ウパルーパ/アホロートル (2건)
  [/(?<![가-힣])영창(?=을? *(?:하|했|해|할|함|한|합))/g, '詠唱'], // YEONGCHANG: 영창하다(詠唱)를 DeepL이 懲罰室/懲罰房로 (2건, 군대 영창 가다는 제외)
  [/(?<=^\s*(?:&lt;@!?\d+&gt;\s*)?)(?:뭐|머)야(?=(?:[\s.~!?…ㅋ]|<x>[^<]*<\/x>)*$)/g, 'なに'], // MWOYA2: 앞 멘션은 escXml로 &lt;@..&gt;가 돼서 안 걸렸음 // MWOYA: 단독 뭐야/머야를 DeepL이 何だよ(시비조)로
  [/(?<=^\s*(?:&lt;@!?\d+&gt;\s*)?)(?:뭐|머)야\s+(?=[가-힣])/g, 'なに、'], // MWOYA3: 문두 뭐야 ~를 DeepL이 何だよ로
  [/(?<=^\s*(?:&lt;@!?\d+&gt;\s*)?)아\s*(?:뭐|머)야(?=(?:[\s.~!?…ㅋ]|<x>[^<]*<\/x>)*$)/g, 'え、なに'], // MWOYA4: 아 뭐야를 DeepL이 あ、何だよ로
  [/(?<=^\s*(?:&lt;@!?\d+&gt;\s*)?)(?:네+[에～]*|넹|넵)(?=[\s.~!…]*$)/g, 'はい'], // NE_HAI: 단독 네/넹을 DeepL이 반말 うん으로
  [/(?<![가-힣])철(?=좀 *있|은(?![가-힣]|.*(?:언제|들|없)))/g, '鉄'], // CHEOL: 마크 철(鉄)을 DeepL이 分別/チョル로 (2건)
  [/(?<![가-힣])마크(?=\s|$|중(?!학|고)|사[셧셨]|샀|서버|스킨|채널|[도는를은이가랑에하할해만좀][^가-힣]?|[!?.~…ㅋ])/g, 'マイクラ'], // MAIKURA: 마크(마인크래프트)를 DeepL이 Mark/マーク로 (덴마크·랜드마크는 앞 글자 확인으로 제외)
  [/(?<![가-힣/])야생(?=\s*(?:중(?![가-힣])|갈|와보|와라|서버|상점|목표|월드|맵)|만?\s*(?:한|하|때려)|에(?:서|도|는)?(?![가-힣])|이나(?=\s)(?!\s*(?:다름|마찬))|[은는이을도]?(?=[\s.~!?…ㅋ]|$)(?!\s*(?:동물|포켓몬|몬스터|몹|짐승|버섯|늑대|고양이|곰|말|새|멧돼지)))/g, 'サバイバル'], // YASAENG: 마크 야생(서버)을 DeepL이 野原/ワイルド/『野生の人々』로 (4건)
  [/(?<![가-힣])[바빠]잉(?=[\s.~!ㅋㅎ]*$)/g, 'バイバイ'], // BAING: 바잉/빠잉을 DeepL이 バイイング/パイン으로 (2건)
  [/(?<![가-힣])사신(?=[은이을도]?(?:[\s.~!?]|$))(?!\s*(?:분|거|건|게|것|걸|적|지|줄|데|뒤|후|다음))/g, '死神'], // SASIN: 외형 사신(死神)을 DeepL이 使者로 (2건, "사신 분"은 제외)
  [/(?<![가-힣])네[더드]라이트/g, 'ネザライト'], // NETHERITE: DeepL ネドライト/ネザーライト (2건)
  [/(?<![가-힣])실화(?=\s*(?:임|냐|야|에[요여용]|예요|인가)|[\s?!]*$)/g, 'マジ'], // SILHWA: 이거 실화임?을 DeepL이 実話/本当の話로 (2건)
  [/(?<![가-힣])함\s*더(?![가-힣])/g, 'もう一回'], // HAMDEO: 함 더(한 번 더)를 DeepL이 もっと/もう一つ로 (2건)
  [/(?<![가-힣])셜커/g, 'シュルカー'], // SHULKER: DeepL シェルカー (5건)
  [/(?<![가-힣])워든/g, 'ウォーデン'], // WARDEN: DeepL ワードン/ワーデン (3건)
  [/(?<![가-힣])광질/g, '採掘'], // GWANGJIL: 광질(마크 채굴)을 DeepL이 光質/光の民로 (2건)
  [/(?<![가-힣])마잘알/g, 'マイクラ通'], // MAJALAL: DeepL マジャラル (2건)
  [/(?<=^\s*(?:(?:그럼|저는?|전|이만|먼저|이제|슬슬|[여어][러려]분|다들|모두|오야스미)\s*)*)들어가\s*(?:볼게[요용여]|볼께요|보겠습니[다당])(?=[\s.~!～]*$)/g, 'お先に失礼します'], // DEUREOGA: 작별 인사 들어가볼게요를 DeepL이 中に入ってみます로 (3건)
  [/(?<![가-힣])구리\s*던전/g, '銅ダンジョン'], // GURI_DUNGEON: 마크 구리 던전을 DeepL이 グリー/クリダンジョン으로 (4건)
  [/(?<![가-힣])날탈/g, '飛行マウント'], // NALTAL: 날탈(나는 탈것)을 DeepL이 ナルタル로 (3건)
  [/(?<![가-힣])개밤티/g, 'めっちゃダサいやつ'], [/밤티/g, 'ダサいやつ'], // BAMTI: 밤티(못생김)를 DeepL이 バムティ/パジャマ로 (5건)
  [/(?<![가-힣])요코세(?![가-힣])/g, 'よこせ'], // YOKOSE: DeepL ヨコセ (2건)
  [/(?<![가-힣])야르(?![가-힣])/g, 'やったー'], // YAREU: 신난다는 뜻 야르를 DeepL이 ヤル/ヤァ로 (2건)
  [/(?<![가-힣])인벤(?!토리)/g, 'インベントリ'], // INVEN: DeepL インベン (2건)
  [/(?<![가-힣])다곡/g, 'ダイヤのツルハシ'], // DAGOK: 마크 다이아 곡괭이를 DeepL이 多曲/ダゴク로 (2건)
  [/(?<![가-힣])수선(?=[은도이을]?\s*(?:삽|팝|책|인챈|있|없|붙|떴|뜸|나왔|발라|발랐|바르|안\s*바))/g, '修繕エンチャント'], // SUSEON: 마크 수선 인챈트를 DeepL이 修理로 (2건)
  [/(?<![가-힣])부평(?!초)/g, '富平'], // BUPYEONG: DeepL プピョン (3건)
  [/(?<![가-힣])아오(?=[ ~.!?…ㅋㅠㅜ]|$)/g, 'あーもう'], // AO: 감탄사 아오를 DeepL이 アオ로 (2건)
  [/(?<![가-힣])아이궁(?![가-힣])/g, 'あらら'], // AIGUNG: DeepL うーん/あーっ (3건)
  [/(?<![가-힣])[넹넵넴](?![가-힣])/g, 'はい'], // NEP: 넵/넹을 DeepL이 うん으로 (3건)
  [/(?<![가-힣])엔[더드] ?드래곤/g, 'エンダードラゴン'], // ENDRAGON: DeepL エンドドラゴン (2건)
  [/(?<![가-힣])외형(?!적)/g, '外見'], // OEHYEONG: 게임 외형을 DeepL이 外装/外形図로 (3건)
  [/(?<![가-힣])정호(?:님|씨|상)(?![가-힣]{2})/g, 'ジョンホさん'], // JEONGHO: DeepL チョン・ホさん (2건)
  [/(?<![가-힣])도달(?:님|씨|상)(?![가-힣]{2})/g, 'ドダルさん'], [/(?<=^\s*)도달(?=이 )/gm, 'ドダル'], // DODAL: 닉네임을 DeepL이 ダラル/ダルル로 (4건, "목표 도달이"는 제외)
  [/(?<![가-힣])뽑기(?=라|를| *또)/g, 'ガチャ'], // PPOPGI: DeepL くじ引き (2건)
  [/(?<![가-힣])오앙(?=[ ~.!?…]|$)/g, 'わあ'], // OANG: 감탄사 오앙을 DeepL이 オアン으로 음역 (3건)
  [/(?<![가-힣])[제재]미나이/g, 'Gemini'], // GEMINI_KO: 제미나이/재미나이를 DeepL이 ジェミナイ/マナさん으로 (2건)
  [/(?<![가-힣])합정/g, '合井'], // HAPJEONG: DeepL ハプジョン (종합정보 등에 안 걸리게 앞 글자 확인)
  [/^(?:웅+|엉)(?=[\s.~!…]*$)/g, 'うん'], // UNG_YES: (단독 엉도 えっ로 오역) 단독 웅을 DeepL이 ウン으로 음역
  // GREET 인사 (존댓말 먼저)
  [/(?<=^\s*(?:&lt;@!?\d+&gt;\s*)?)하시죠(?=[\s.~!…]*$)/g, 'やりましょう'], // HASIJYO: 단독 하시죠를 DeepL이 ですね/ですよね로 (2건)
  [/(?<=데바데.*)균열|균열(?=\s*패스|을?\s*깨)/g, 'リフト'], // DBD_RIFT: 데바데 균열(패스)을 DeepL이 亀裂/クラック으로 (5건)
  [/(?<![가-힣])맛점\s*(?:하세[요용여욤]+|하십[시쇼]+오?|해[요용여]?)?(?!\s*[가-힣?])/g, 'お昼おいしく食べてね'], // MATJEOM: 맛점(맛있는 점심)을 DeepL이 ごちそうさま로 (2건)
  [/(?<![가-힣])존아[요여용](?![가-힣])/g, 'おはようございます'], [/(?<![가-힣])존아(?![가-힣])/g, 'おはよう'], // JONA2: 존아 = 좋은 아침 줄임말 (주인 정정, GPT가 おやすみ로 1건)
  [/(?<![가-힣])조아[요여](?=[\s.~!?…ㅋㅎ^]*$)/g, 'いいですね'], [/(?<![가-힣])조아(?=[\s.~!?…ㅋㅎ^]*$)/g, 'いいね'], // JONA: 단독 조아 = 좋아
  [/(?<![가-힣])히메사마/g, '姫様'], // HIMESAMA: DeepL ヒメ様 (2건)
  [/(?<![가-힣])어서\s*(?:오세|와)[요용욘여]?[오옹요~]*(?![가-힣])/g, 'いらっしゃい'], // GREET2: DeepL ようこそ/どうぞお入りください 딱딱함
  [/(?<![가-힣])하이\s*하이[요용여]?(?![가-힣])/g, 'やっほー'], // HAIHAI: 하이하이(요)를 DeepL이 やあやあ/こんにちは로 (2건)
  [/(?<![가-힣])하이[요용여](?![가-힣])/g, 'やっほー'], // GREET2: DeepL こんにちは
  [/(?<![가-힣])잘가[요용여]?(?![가-힣])/g, 'またね'], // GREET3: 잘가요/잘가용을 DeepL이 さようなら/行ってらっしゃい로
  [/좋은\s*아침(이에요|이예요|입니다|이에용|이에여|요)/g, 'おはようございます'],
  [/(?<![가-힣])(?:젛은|좋른|좋흔|조흔|조흥ㄴ?)\s*아침/g, 'おはよう'], // GOODMORN_TYPO: 좋은아침 오타(젛은/좋른/조흥ㄴ)를 DeepL이 素敵な朝/ジョフン、おはよう로 (3건)
  [/좋은\s*아침|굿\s*모닝|굿모닝/g, 'おはよう'],
  [/(?<![가-힣])갱(?:차|찬)(?:나|아)(?:요|여|용|유)(?![가-힣])/g, '大丈夫です'], [/(?<![가-힣])갱(?:차|찬)(?:나|아)(?![가-힣])/g, '大丈夫'], // GAENGCHANA: 괜찮아 애교체 갱차나를 DeepL이 大変だな/누락 (2건)
  [/안녕히\s*주무세요|안녕히\s*주무십시오/g, 'おやすみなさい'],
  [/잘\s*자요|잘\s*자세요/g, 'おやすみなさい'],
  [/(?<![가-힣])잘\s*자(?![가-힣])|굿\s*나잇|굿나잇|굿밤(?:이?[용요여](?![가-힣]))?/g, 'おやすみ'],
  [/수고\s*하셨습니다|수고\s*하셨어요|수고\s*많으셨습니다|고생\s*하셨습니다|고생\s*하셨어요/g, 'お疲れ様です'],
  [/(수고|고생)\s*(했어요|했습니다|하셨어요|하셨습니다|많으셨어요|많으셨습니다)/g, 'お疲れ様です'],
  [/수고\s*했어|수고\s*했다|고생\s*했어|수고링|수고요/g, 'お疲れ'],
  [/잘\s*먹겠습니다/g, 'いただきます'], [/잘\s*먹었습니다/g, 'ごちそうさまでした'],
  [/다녀오겠습니다/g, 'いってきます'], [/다녀왔습니다/g, 'ただいま'],
  [/오랜만이에요|오랜만입니다/g, 'お久しぶりです'], [/오랜만(이야|이다)?(?![가-힣])/g, '久しぶり'],
  [/현피\s*(?:뜨자|뜰래|뜨까|ㄱ)/g, 'リアルでタイマンしよう'], [/현피/g, 'リアルファイト'], // HYEONPI: DeepL リアルで会おう/編み物をしよう/음역
  [/대방어/g, '大ブリ'], [/(?<=수산\s*)방어|방어(?=\s*(?:회|먹|철|뱃살|사시미))/g, 'ブリ'], // BANGEO: 생선 방어를 DeepL이 ハタ/ヒラマサ/大盛り/大マグロ로
  [/레포(?!트)/g, 'REPO'],
  [/몬헌/g, 'モンハン'], [/데바데/g, 'DbD'], [/배그/g, 'PUBG'], [/에펙/g, 'APEX'],
  [/머랭\s*롤/g, 'メレンゲロール'], [/(?<!케이크|케익|스위스|에그|크림|김밥|캘리포니아|모찌|롤)롤(?=\s|$|[을를이가은는도만하])/g, 'LoL'], // ROLL_FOOD: 머랭롤 등 음식 롤이 LoL로 바뀜 (2건)
  [/노잼/g, 'つまらん'], [/꿀잼/g, 'めっちゃ面白い'], [/개꿀/g, '最高'],
  [/멘붕/g, 'パニック'], [/존맛(탱)?/g, 'めっちゃうまい'], [/레알/g, 'マジ'],
  [/(?<=^|\s)헐(?=\s|$|[ㅋ~!?.])/g, 'えっ'],  [/^야[\s,]+/g, 'ねえ、'], // YA_NEE: 문장 첫 "야 "를 DeepL이 ヤ로 음역함
];
const JA_ONLY = [
  [/(?<![ぁ-んァ-ヶー一-龠])(?:くるま|クルマ)(?=さん|ちゃん|くん|君|様|bot|Bot|BOT|ボット)/g, '쿠루마'], // KURUMA_NAME: くるまさん/クルマbot을 DeepL이 자동차 씨/자동차 봇으로 (2건)
  [/おはようございます|おはようございまーす/g, '좋은 아침이에요'],
  [/おはよう|おは(?![ぁ-ん])|おっは/g, '좋은 아침'],
  [/おやすみなさい/g, '안녕히 주무세요'], [/おやすみ|おやすー/g, '잘 자'],
  [/(お疲れ|おつかれ)(様|さま)(です|でした)/g, '수고하셨습니다'],
  [/(お疲れ|おつかれ)(様|さま)?/g, '수고했어'], // OTSU_SAMA: おつかれさま → 수고했어님 방지
  [/いってきます|行ってきます/g, '다녀올게'], [/ただいま/g, '다녀왔어'],
  [/お久しぶりです/g, '오랜만이에요'], [/(?:久し|ひさし)ぶりに/g, '오랜만에'], [/(?:久し|ひさし)ぶり(?!の)/g, '오랜만이야'], // HISASHI_NI: 문장 중간 久しぶりに가 '오랜만이야라서'로 깨지던 것
  [/大草原/g, 'ㅋㅋㅋㅋㅋ'],
  [/(?<![一-龠])草生え[るたてまし]*/g, 'ㅋㅋㅋ'],
  [/(?<![一-龠])草(?=\s|$|[wｗ!！?？。])/g, 'ㅋㅋㅋ'],
  [/[（(]笑[)）]/g, 'ㅋㅋ'],
  [/ワロタ|ワロス/g, 'ㅋㅋㅋ'],
  [/それな/g, 'ㅇㅈ'],
  [/(?<=^|\s)(りょ|りょうかい|りょーかい)(?=\s|$|[!！~～])/g, 'ㅇㅋ'],
  [/(?<=^|\s)(おつ|乙)(?=\s|$|[!！~～ー])/g, '수고'],
  [/ぴえん/g, 'ㅠㅠ'],
  [/エモい/g, '감성 터짐'],
];
const CHOSEONG = {
  'ㅇㅇ': 'うんうん', 'ㅇㅋ': 'OK', 'ㄴㄴ': 'いやいや', 'ㄱㄱ': '行こ',
  'ㄱㅅ': 'ありがと', 'ㄳ': 'ありがと', 'ㅈㅅ': 'ごめん', 'ㅊㅋ': 'おめでと',
  'ㅅㄱ': 'おつ', 'ㄹㅇ': 'マジ', 'ㅇㅈ': 'それな', 'ㄷㄷ': 'ガクブル',
  'ㅎㄷㄷ': 'ガクブル', 'ㅂㅂ': 'バイバイ', 'ㅎㅇ': 'やほ', 'ㄱㅇㅇ': 'かわいい',
  'ㅁㅊ': 'やば', 'ㅇㄷ': 'どこ', 'ㅈㄱㄴ': 'タイトル通り',
};
const KO_HONORIFIC = { '상': 'さん', '씨': 'さん', '님': 'さん', '짱': 'ちゃん', '쿤': 'くん', '사마': 'さま' };
const JA_HONORIFIC = { 'さん': '상', 'ちゃん': '짱', 'くん': '쿤', '君': '쿤', 'さま': '사마', '様': '사마' };

let namePairs = [];
const NAMES_FILE = require('path').join(__dirname, 'names.json');
let EXTRA_NAMES = [];
try { EXTRA_NAMES = JSON.parse(require('fs').readFileSync(NAMES_FILE, 'utf8')); } catch {}
let baseNames = [];
function setNames(pairs) {
  if (pairs) baseNames = pairs;
  namePairs = [...EXTRA_NAMES.map(([ko, ja]) => [ko, [ja]]), ...baseNames].sort((x, y) => y[0].length - x[0].length);
}
async function handleNameCommand(m, arg) {
  const R = (c) => m.reply({ content: c, allowedMentions: { repliedUser: false } });
  const save = () => { require('fs').writeFileSync(NAMES_FILE, JSON.stringify(EXTRA_NAMES, null, 1)); setNames(); };
  const del = arg.match(/^(삭제|削除|del|remove)\s+(.+)$/i);
  if (!arg || /^(목록|一覧|list)$/i.test(arg)) {
    const list = EXTRA_NAMES.map(([k, j]) => `${k} ↔ ${j}`).join('\n') || '(없음 / なし)';
    return R(`👤 **이름 사전 / 名前辞書** (${EXTRA_NAMES.length})\n${list}\n-# 추가/追加: \`!이름 느그리 = ヌグリ\` · 삭제/削除: \`!이름 삭제 느그리\`\n-# 상/짱/쿤/님 ↔ さん/ちゃん/くん 자동 처리`);
  }
  if (del) {
    const w = unquote(del[2]), n = EXTRA_NAMES.length;
    EXTRA_NAMES = EXTRA_NAMES.filter(([k, j]) => k !== w && j !== w);
    save();
    return R(n !== EXTRA_NAMES.length ? `🗑️ 삭제 / 削除: ${w}` : `❓ 없음 / 見つかりません: ${w}`);
  }
  const add = arg.match(/^(.+?)\s*=\s*(.+)$/);
  if (!add) return R('형식 / 形式: `!이름 느그리 = ヌグリ`');
  let [, a, b] = add; a = unquote(a); b = unquote(b);
  if (!/[가-힣]/.test(a) && /[가-힣]/.test(b)) [a, b] = [b, a];
  if (!/[가-힣]/.test(a) || /[가-힣]/.test(b)) return R('❌ 한국어 = 일본어 순서로 / 韓国語 = 日本語');
  EXTRA_NAMES = EXTRA_NAMES.filter(([k]) => k !== a);
  EXTRA_NAMES.push([a, b]);
  save();
  return R(`✅ 이름 등록 / 登録: ${a} ↔ ${b}\n-# ${a}상 ↔ ${b}さん 도 자동 / も自動`);
}

const JONG_K = 24, JONG_H = 27;
function splitLaughJong(s) {
  return s.replace(/([가-힣])(?=[ㅋㅎ]|\s*[ㅋㅎ]|$|\s)/g, (ch, _a, off, str) => {
    const c = ch.charCodeAt(0) - 0xac00;
    const jong = c % 28;
    if (jong !== JONG_K && jong !== JONG_H) return ch;
    if ('엌녘읔킄'.includes(ch)) return ch;
    if (jong === JONG_H && !/^\s*ㅎ/.test(str.slice(off + 1))) return ch;
    return String.fromCharCode(0xac00 + c - jong) + (jong === JONG_K ? 'ㅋ' : 'ㅎ');
  });
}

function preKO(s) {
  s = splitLaughJong(s);
  s = s.replace(/(?<![ㄱ-ㅎ])(?:ㅇㅋ)+/g, () => X('オッケー')); // OKOK: ㅇㅋ의 ㅋ이 웃음으로 잡혀 ow/ㅇwㅇw로 깨지던 것
  s = s.replace(/(ㅋ{2,})[키크큐킥](?=[\sㅠㅜ!?.~～]|$)/g, '$1ㅋ'); // LAUGH_TAIL: ㅋㅋㅋ키/큐 끝 음절을 DeepL이 キ/キュー로 남김
  s = s.replace(/(?:ㅋ+ㄱ(?=ㅋ))+ㅋ+ㄱ?(?!ㄱ)/g, (m) => m.replace(/ㄱ/g, 'ㅋ')); // LAUGH_KG: ㅋㄱㅋㄱ를 DeepL이 wㄱwㄱ로
  s = s.replace(/ㅋ[ㅋㅎ]*ㅎ[ㅋㅎ]*ㅋ/g, (m) => m.replace(/ㅎ/g, 'ㅋ')); // LAUGH_MIXH: ㅋㅋㅋㅎㅋㅋ의 ㅎ을 DeepL이 h로 남김
  s = s.replace(/([가-힣])[ㅏㅑㅓㅕㅗㅛㅡㅣㅐㅔ]+/g, '$1～');
  s = s.replace(/[ㅠㅜ]+_+[ㅠㅜ]+/g, () => X('😭')); // TT_FACE: ㅠ_ㅠ가 😢_😢로 나뉨
  s = s.replace(/[ㅠㅜ]{2,}/g, () => X('😭'));
  s = s.replace(/[ㅠㅜ]/g, () => X('😢')); // SOB1: 단독 ㅠ/ㅜ를 DeepL이 그대로 남김
  for (const [ko, jas] of namePairs)
    for (const [h, jh] of Object.entries(KO_HONORIFIC))
      s = s.replace(new RegExp(esc(ko + h), 'g'), X(jas[0] + jh));
  s = s.replace(/ㅋ(?:\s*ㅋ)*/g, (m) => X('w'.repeat(Math.min(m.replace(/\s/g, '').length, 8))));
  s = s.replace(/ㅎ{2,}/g, () => X('ふふ'));
  const keys = Object.keys(CHOSEONG).sort((a, b) => b.length - a.length);
  s = s.replace(new RegExp(`(^|[\\s!?.~～])(${keys.map(esc).join('|')})+(?=$|[\\s!?.~～<])`, 'g'),
    (m, pre, k) => pre + X(CHOSEONG[k]));
  s = s.replace(/새해 *복 *(?:많이|마니) *받(으[세시십][가-힣]*|아[요용여]|자[요용여]|아|자)(?![가-힣])/g, (_m, e) => { // SAEBOK: 새해 인사를 DeepL이 1월에도 良いお年を로 (7건). 12월엔 よいお年を
    const dec = new Date(Date.now() + 9 * 3600e3).getUTCMonth() === 11, polite = !/^[아자]$/.test(e);
    return X((dec ? (polite ? 'よいお年をお迎えください' : 'よいお年を') : 'あけましておめでとう' + (polite ? 'ございます' : '')) + (/고$/.test(e) ? '。' : ''));
  });
  s = s.replace(/(?<![가-힣])발광석/g, '글로우스톤').replace(/(?<=글로우스톤[은을도]? *)캐(와야|오면|올)/g, '캐 $1'); // BALGWANG: 마크 발광석을 DeepL이 発光石로 (4건)
  s = s.replace(/(?<![가-힣])([0-9]+)트(?=면|만에|째|[^가-힣]|$)(?! *(?:했|해|함))/g, (_m, n) => X(n + '回目')); // TEU: 1트(한 번 시도)를 DeepL이 1トラ/1回再生으로 (2건)
  s = s.replace(/(?<![가-힣]|(?:서버|로비|맵|시스템|[가-힣]+[을를]) *)개편(하네|함|하다)(?=요?(?![가-힣]))/g, '엄청 편$1'); // GAEPYEON: 개편하네(엄청 편하네)를 DeepL이 改編/リニューアル로 (3건)
  s = s.replace(/(?<![가-힣])좀따가? */g, '이따가 '); // JOMTTA: 좀따(좀 이따)를 DeepL이 もうすぐ/すぐ持ってきます로 (2건)
  s = s.replace(/(?<![가-힣])개오반데(?![가-힣])/g, '진짜 말도 안 되는데'); // GAE_OBANDE: DeepL ガオバンデ (2건)
  s = s.replace(/^\s*하실\s*분(?=[\s~～!.]*$)/g, () => X('やる人いますか？')); // HASILBUN: 단독 하실 분을 DeepL이 やってくれる人으로 (2건)
  s = s.replace(/할\s*사람(?=(?:\s|[~～!.]|<x>[^<]*<\/x>)*$)/g, '할 사람 있어?'); // RECRUIT_Q: 끝이 "할 사람"이면 DeepL이 相手로 번역함
  s = s.replace(/토꼈/g, '도망쳤').replace(/토낀/g, '도망친').replace(/토껴/g, '도망쳐'); // TOKKI: 토끼다(도망) 속어를 DeepL이 気づく/吐く로 오역
  s = s.replace(/기여(?=[운워웡움웠울])/g, '귀여').replace(/귀여웡/g, '귀여워');
  s = s.replace(/[튕팅][겼겻]/g, '접속이 끊겼').replace(/[튕팅]김/g, '접속 끊김'); // TTEUNG2: 팅겼/튕김/팅김도 (飛び出しました/無視された 오역) // TTEUNG: 게임 튕김(접속 끊김)을 DeepL이 振られた/弾かれた로 오역
  s = s.replace(/(?<![가-힣])모해(?=요?(?![가-힣]))/g, '뭐해'); // MOHAE: 뭐해 장난 표기 모해를 DeepL이 中傷/どうした로 오역
  s = s.replace(/미아내/g, '미안해'); // MIANAE: 미안해 장난 표기 미아내를 DeepL이 ミア内/迷子로 오역
  s = s.replace(/들켯/g, '들켰'); // DEULKYEOT: 들켰 오타 들켯을 DeepL이 覗いた로 오역
  s = s.replace(/(?<=[해돼줘아어세죠네게래워와봐져때듯])용(?![가-힣A-Za-z0-9])/g, '요').replace(/(?<=[세네]|[가-힣][어아예나고와군데])여(?![가-힣A-Za-z0-9])/g, '요') /* YEO_YO: ~세여/~네여도 요로 (DeepL이 来い/な 반말로) */ /* YEO_YO2: ~했어여/좋아여/뭐예여도 (DeepL お疲れだ/いいよ 반말 3건) */.replace(/니다용(?![가-힣A-Za-z0-9])/g, '니다').replace(/(?<=[가-힣])니당(?![가-힣A-Za-z0-9])/g, '니다').replace(/(?<=드)려용(?![가-힣A-Za-z0-9])/g, '려요'); /* NAYEO: ~나여/~려고여도 (DeepL やるのか/と思う 반말 2건) */ /* YONG_TTAE: 어때용/~일듯용도 (DeepL どう？/無理そうだ 반말 2건) */ /* NIDANG: ~습니당/~드려용도 (DeepL 了解した/おめでとう 반말 2건) */ /* GUNYEO: ~군여/~데여/~와여도 (DeepL よ/のか/だぞ 반말 3건) */ // YONG_YO: 애교 어미 ~용을 DeepL이 반말(いいんだ/お願いするよ/いいよ)로
  s = s.replace(/(?<![가-힣])(부자|거지|흑우|호구|천재|바보|일진이)네(?![가-힣])/g, '$1구나'); // BUJANE: 부자네/흑우네를 DeepL이 金持ちの家/黒牛の家로 (3건)
  s = s.replace(/(?<![가-힣])농사랑(?=\s)/g, '농사하고'); // NONGSA: 농사랑 낚시를 DeepL이 農愛로 (2건)
  s = s.replace(/마싯/g, '맛있').replace(/(?<=모르|하|가|되|돼|오|좋|있|없|알|먹|보|자|죽|주|싶)겟(?=[다어네덩당지는습])/g, '겠').replace(/(?<=[겠있었했]|쩐)[덩당](?![가-힣])/g, '다'); // MASIT: 마싯음/모르겟덩/쩐당을 DeepL이 음역 (4건)
  s = s.replace(/(?<=[가-힣])잔아(?![가-힣])/g, '잖아'); // JANA: 하잔아/너무한잔아를 DeepL이 ハジャンア/飲みすぎだ로 (2건)
  s = s.replace(/보셈(?![가-힣])/g, '보세요'); // BOSEM: 와보셈/청룡보셈을 DeepL이 ワボセム/計算으로 (2건)
  s = s.replace(/밤틴(?=데|가|거|듯)/g, '밤티인'); // BAMTI2
  s = s.replace(/[.][/][가-힣]+(?![가-힣])(?: (?:나가기|생성|경계|초대|수락|거절|목록)(?![가-힣]))?(?: (?=[^ ]))?/g, (c) => X(c)); // CMD_KEEP: ./야생목표 같은 게임 명령어까지 번역되던 것 (2건)
  s = s.replace(/(?<![가-힣])킵인벤(?!토리)/g, () => X('キープインベントリ')); // INVEN2
  s = s.replace(/(?<!오줌\s*|똥\s*|[가-힣])(개|존나\s*|ㅈㄴ\s*)?지(린다|리죠|리긴)/g, (_m, g, e) => (g ? '진짜 ' : '') + '대단' + ({ 린다: '하다', 리죠: '하죠', 리긴: '하긴 ' })[e]); // JIRI: 지린다/지리죠를 DeepL이 うんちをする/ジリジョ로 (4건)
  s = s.replace(/(?<!오줌 *|똥 *|바지 *|[가-힣])지(?:릴 *듯|[렸렷]다)(?![가-힣])/g, (m) => (m.includes('듯') ? '대단할 것 같아' : '대단했다')); // JIRI2: 지릴듯/지렷다를 DeepL이 漏れそう/はっきりしている로 (2건)
  s = s.replace(/(?<![가-힣])(?:개|ㅈ|ㅈㄴ\s*)간지(네|남|난다|나네)/g, (_m, e) => '진짜 멋있' + ({ 네: '네', 남: '음', 난다: '다', 나네: '네' })[e]); // GANJI: 개간지네를 DeepL이 開拓地/カッコいい男로 (2건)
  s = s.replace(/(?<![가-힣])개커(?![가-힣])/g, '엄청 커').replace(/(?<![가-힣])개오바(?=임|야|다|네|지|$|[^가-힣])(?:임|야|다|네|지)?(?![가-힣])/g, '진짜 너무해'); // GAE_PRE: 개커/개오바를 DeepL이 ガッカー/ガオバ로 음역 (2건)
  s = s.replace(/(?<![가-힣])감사용(?=[ ~.!?…]*$)/gm, '감사해요'); // GAMSAYONG: 감사용을 DeepL이 監査用으로 (2건)
  s = s.replace(/^(\s*(?:아 |근데 |그럼 )?)저 (?=(?:한|두|세|\d+) ?시간|몇 ?시|\d+ ?시|지금|이제|방금|아까|어제|오늘|내일|아직|벌써|[가-힣]+ ?(?:만들어서|뽑음|뽑았|했음|했어|샀음|샀어|갔음|왔음|봤음)(?:요|는데)?[ .!?~ㅋㅎㅠㅜ]*$)/gm, '$1저는 '); // JEO_NEUN: 나(저)를 DeepL이 あの/あれ로 (5건)
  s = s.replace(/(?<![가-힣])잠시만[요여용](?![가-힣])/g, () => X('ちょっと待ってください')); // JAMSI: DeepL 待ってくれ/待って (2건)
  s = s.replace(/(?<![가-힣])(가|하지 ?마)셈(?![가-힣])/g, '$1세요').replace(/(?<=^\s*)마셈(?![가-힣])/gm, '하지 마세요'); // GASEM: 가셈/마셈을 DeepL이 ガセム/マセム로 (2건)
  s = s.replace(/(?<![가-힣])(?<!가챠(?:로|에서) *)나비를? *뽑/g, '가챠로 나비 뽑'); // NABI: 나비 뽑다(가챠)를 DeepL이 捕まえる/くじを引く로 (2건)
  s = s.replace(/^(\s*)더 뽑(?=으세|아요|아봐|으셈|자)/gm, '$1가챠 더 뽑').replace(/(?<=외형[^\n]*)(?<!가챠(?:로|를)? *)(?<![가-힣])뽑(?!기)/g, '가챠로 뽑'); // PPOP_DEO: 더 뽑아요/외형 뽑다를 DeepL이 選ぶ/取り外す로 (3건)
  s = s.replace(/^(\s*)전 (?!남친|여친|남편|부인|직장|회사|애인|주인|시즌|세계|국민|대통령|날|주 |달 |판|버전)(?=[^\n]*(?:요|여|용|니다|데|음|함|임|서)(?:[ .!?~ㅋㅎㅠㅜ]|<x>[^<]*<[/]x>)*$)/gm, '$1저는 '); // JEON_NEUN: 전(저는)을 DeepL이 元/以前로 (2건)
  s = s.replace(/미쳣/g, '미쳤'); // MICHYEOT: 미쳤 오타 미쳣을 DeepL이 ミチェジ로 음역 // KIYEO: 귀여운 오타 기여운/기여웡을 DeepL이 キユン/キ・ヨウォン으로 음역
  s = s.replace(/있으신\s*분(?=[\s~～!.]*$)/g, '있으신 분 있나요?'); // ISSEUSIN: 끝이 "있으신 분"이면 DeepL이 方がいたら/お持ちの方로 끊김 (2건)
  s = s.replace(/하실\s*분(?=(?:\s|[~～!.]|<x>[^<]*<\/x>)*$)/g, '하실 분 있나요?'); // RECRUIT_Q2: 끝이 "하실 분"이면 DeepL이 "~する人"로 끊김
  for (const [re, ja] of KO_ONLY) s = s.replace(re, () => X(ja));
  return s;
}

function preJA(s) {
  s = s.replace(/[.][/](?:友達の所へ|[ァ-ヶー一-龠]+)(?: (?:メニュー|出る|生成|招待|一覧)(?![ぁ-んァ-ヶー一-龠]))?(?: (?=[^ ]))?/g, (c) => X(c)); // CMD_KEEP_JA: ./ロビー 같은 게임 명령어를 DeepL이 ./로비로 번역 (12건)
  s = s.replace(/(?<![A-Za-z0-9.:/])[wｗ]{2,}(?![A-Za-z0-9.])/g, (m) => X( /* URL_WWW: https://www. 의 www가 ㅋㅋㅋㅋ로 바뀌어 링크가 깨지던 것 */ 'ㅋ'.repeat(Math.min(m.length + 1, 8))));
  s = s.replace(/([ぁ-んァ-ヶ一-龠ー!！?？])[wｗ](?=$|\s)/g, '$1' + X('ㅋㅋ'));
  for (const [ko, jas] of namePairs)
    for (const ja of jas)
      for (const [h, kh] of Object.entries(JA_HONORIFIC))
        s = s.replace(new RegExp(esc(ja + h), 'g'), X(ko + kh));
  for (const [re, ko] of JA_ONLY) s = s.replace(re, () => X(ko));
  return s;
}

function mapOutside(s, fn) {
  return s.split(/(<x>[\s\S]*?<\/x>)/).map((p) => (p.startsWith('<x>') ? p : fn(p))).join('');
}
function applyTerms(s) {
  const list = [...TERMS].sort((a, b) => b.from.length - a.from.length);
  for (const { from, to } of list) s = mapOutside(s, (p) => p.split(from).join(X(to)));
  return s;
}
function protectPlainNames(s, target) {
  const map = [];
  for (const [ko, jas] of namePairs) {
    if (target === 'JA') map.push([ko, jas[0]]);
    else for (const ja of jas) map.push([ja, ko]);
  }
  map.sort((a, b) => b[0].length - a[0].length);
  for (const [from, to] of map) s = mapOutside(s, (p) => p.split(from).join(X(to)));
  return s;
}
const onlyProtected = (s) => s.replace(/<x>[\s\S]*?<\/x>/g, '').replace(/[\s!?.~～〜ー！？。、]/g, '') === '';
const stripTags = (s) => s.replace(/<\/?x>/g, '');
const escXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unescXml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

const history = new Map();
const contextFor = new Map();
const authorFor = new Map();
const PRONOUN_FILE = path.join(__dirname, 'pronouns.json');
let PRONOUNS = {};
try { PRONOUNS = JSON.parse(fs.readFileSync(PRONOUN_FILE, 'utf8')); } catch {}
function applyPronoun(out, target, src) {
  let p = PRONOUNS[authorFor.get(src)] ?? (process.env.DEFAULT_PRONOUN || '私');
  if (p === 'keep') p = null;
  if (target !== 'JA' || !p) return out;
  return out.replace(/(僕|俺|ボク|オレ)(ら|たち|達)/g, p + 'たち').replace(/僕|俺|ボク|オレ/g, p);
}
async function handlePronounCommand(m, arg) {
  const R = (content) => m.reply({ content, allowedMentions: { repliedUser: false } });
  if (!arg) return R('기본 私 / デフォルト私 · 변경: `!일인칭 俺` · 그대로: `!일인칭 그대로` · 기본값: `!일인칭 해제`');
  if (/^(그대로|원래|そのまま|keep)$/i.test(arg)) {
    PRONOUNS[m.author.id] = 'keep';
    fs.writeFileSync(PRONOUN_FILE, JSON.stringify(PRONOUNS, null, 1));
    return R('✅ 1인칭 그대로 / 一人称そのまま');
  }
  if (/^(해제|解除|off|reset)$/i.test(arg)) {
    delete PRONOUNS[m.author.id];
    fs.writeFileSync(PRONOUN_FILE, JSON.stringify(PRONOUNS, null, 1));
    return R('🗑️ 기본값(私)으로 / デフォルト(私)に戻しました');
  }
  if (arg.length > 6) return R('❌ 6자 이내 / 6文字以内');
  PRONOUNS[m.author.id] = arg;
  fs.writeFileSync(PRONOUN_FILE, JSON.stringify(PRONOUNS, null, 1));
  return R(`✅ 내 1인칭 / 一人称: ${arg}`);
}
let detectFn = null;

let clientRef = null;
async function weeklyReport(reset = true) {   // LLM_WEEKLY
  const ch = process.env.TR_TEST_CHANNEL; if (!ch || !clientRef) return;
  const c = await clientRef.channels.fetch(ch).catch(() => null); if (!c) return;
  const st = llmState(); const wk = st.wk || { usd: 0, calls: 0, fallback: 0 };
  const credit = +(process.env.LLM_CREDIT_USD || 5);
  const left = Math.max(0, credit - (st.total || 0));
  let dl = '';
  try {
    const r = await fetch('https://api-free.deepl.com/v2/usage', { headers: { Authorization: `DeepL-Auth-Key ${process.env.DEEPL_API_KEY}` } });
    const u = await r.json(); dl = `${u.character_count.toLocaleString()} / ${u.character_limit.toLocaleString()}자 (${Math.round(u.character_count / u.character_limit * 100)}%)`;
  } catch { dl = '조회 실패'; }
  const now = !process.env.OPENAI_API_KEY ? 'DeepL (키 없음)' : st.mode === 'deepl' ? `DeepL 고정${st.reason ? ' (' + st.reason + ')' : ''}` : llmYen() >= LLM.budget() ? 'DeepL (이번 달 한도)' : `GPT (${LLM.model()})`;
  await c.send({ content: [
    '📊 **번역 주간 리포트**',
    `지금: ${now}`,
    `이번 주: GPT ${wk.calls}회 · 약 ${(wk.usd * LLM.yen()).toFixed(1)}엔 · DeepL 대체 ${wk.fallback}회`,
    `이번 달(${st.month}): 약 ${llmYen().toFixed(1)}엔 / ${LLM.budget()}엔` + (st.ask ? ` (이 중 "야 쿠루마" ${st.ask.calls}회 · 약 ${(st.ask.usd * LLM.yen()).toFixed(1)}엔)` : ''),
    `OpenAI 남은 크레딧(추정): 약 $${left.toFixed(2)} / $${credit}` + (wk.usd > 0 ? ` · 이 속도면 ${left / wk.usd > 104 ? '2년 이상' : '약 ' + Math.round(left / wk.usd) + '주'}` : ''),
    `DeepL 이번 주기: ${dl}`,
    '-# 추정치라 실제 잔액은 OpenAI Billing에서 확인',
  ].join('\n') }).catch(() => {});
  if (reset) { st.wk = { usd: 0, calls: 0, fallback: 0 }; saveLlm(); }
}
function scheduleWeekly() {
  const J = new Date(Date.now() + 9 * 3600e3);
  const next = new Date(Date.UTC(J.getUTCFullYear(), J.getUTCMonth(), J.getUTCDate(), 1, 0, 0));   // 10:00 JST = 01:00 UTC
  let add = (8 - J.getUTCDay()) % 7; if (add === 0 && J.getUTCHours() >= 10) add = 7;
  const wait = next.getTime() + add * 86400e3 - Date.now();
  setTimeout(async () => { await weeklyReport().catch((e) => console.error('[llm] 리포트', e.message)); scheduleWeekly(); }, Math.max(60e3, wait));
}
function attach(client, pairs, detect) {
  clientRef = client;
  client.once('clientReady', scheduleWeekly);
  setNames(pairs);
  detectFn = detect || null;
  client.prependListener('messageCreate', (m) => {
    if (m.author?.bot || m.webhookId || !m.content) return;
    const h = history.get(m.channelId) || [];
    contextFor.set(m.content, h.slice(-3).join('\n'));
    authorFor.set(m.content, m.author.id);
    if (authorFor.size > 300) authorFor.delete(authorFor.keys().next().value);
    if (contextFor.size > 300) contextFor.delete(contextFor.keys().next().value);
    h.push(m.content.slice(0, 200));
    if (h.length > 5) h.shift();
    history.set(m.channelId, h);
  });
  client.on('messageCreate', (m) => {
    if (m.author?.bot || m.webhookId) return;
    const mm = (m.content || '').match(/^!(단어|用語|word)(?:\s+([\s\S]*))?$/i);
    if (mm) handleTermCommand(m, (mm[2] || '').trim()).catch((e) => console.error('[tr] 단어장', e));
    const nm = (m.content || '').match(/^!(이름|名前|name)(?:\s+([\s\S]*))?$/i);
    if (nm) handleNameCommand(m, (nm[2] || '').trim()).catch((e) => console.error('[tr] 이름', e));
    const pm = (m.content || '').match(/^!(일인칭|一人称)(?:\s+(.*))?$/);
    if (pm) handlePronounCommand(m, (pm[2] || '').trim()).catch((e) => console.error('[tr] 일인칭', e));
    const cm = (m.content || '').match(/^!(비교|比較)\s+([\s\S]+)$/);
    if (cm && (m.channelId === process.env.TR_TEST_CHANNEL || m.guild?.ownerId === m.author.id)) (async () => {
      const src = cm[2].trim(); const tgt = /[가-힣ㄱ-ㅎ]/.test(src) ? 'JA' : 'KO';
      const g = await llmTranslate(src, tgt).catch((e) => '(실패: ' + e.message + ')');
      const d = await translate(src, tgt, true).catch((e) => '(실패: ' + e.message + ')');
      await m.reply({ content: `🤖 GPT: ${g || '(사용 안 함: 한도/모드/길이)'}\n📘 DeepL: ${d}`, allowedMentions: { repliedUser: false } });
    })().catch((e) => console.error('[llm] 비교', e));
    if (/^!(번역리포트|翻訳レポート)$/.test((m.content || '').trim()) && (m.channelId === process.env.TR_TEST_CHANNEL || m.guild?.ownerId === m.author.id))
      weeklyReport(false).catch((e) => console.error('[llm] 리포트', e.message));
    const lm = (m.content || '').match(/^!(번역상태|翻訳ステータス)(?:\s+(.*))?$/);
    if (lm) handleLlmCommand(m, (lm[2] || '').trim()).catch((e) => console.error('[llm] 상태', e));
  });
  console.log('[tr] translate-rules 적용됨');
}

const HAS_KO = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;
const unquote = (x) => String(x).trim().replace(/^["“”「『]+|["“”」』]+$/g, '').trim();
async function handleTermCommand(m, arg) {
  const by = m.member?.displayName || m.author.username;
  const del = arg.match(/^(삭제|削除|del|remove)\s+(.+)$/i);
  const R = (content) => m.reply({ content, allowedMentions: { repliedUser: false } });
  if (!arg || /^(목록|一覧|list)$/i.test(arg)) {
    const seen = new Set(), lines = [];
    for (const t of TERMS) {
      const back = TERMS.find((u) => u.from === t.to && u.to === t.from);
      const key = back ? [t.from, t.to].sort().join('|') : t.from + '>' + t.to;
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push(back ? `${t.from} ↔ ${t.to}` : `${t.from} → ${t.to}`);
    }
    let body = lines.length ? lines.join('\n') : '(없음 / なし)';
    if (body.length > 1700) body = body.slice(0, 1700) + '\n…';
    return R('📖 **단어장 / 用語集** (' + lines.length + ')\n' + body +
      '\n-# 추가/追加: `!단어 섹시상 = セクシーさん` (양방향) · `!단어 레포 > REPO` (한쪽만)\n-# 삭제/削除: `!단어 삭제 섹시상`');
  }
  if (del) {
    const w = unquote(del[2]), before = TERMS.length;
    const pair = TERMS.find((t) => t.from === w);
    TERMS = TERMS.filter((t) => t.from !== w && !(pair && t.from === pair.to && t.to === w));
    saveTerms();
    return R(before !== TERMS.length ? `🗑️ 삭제 / 削除: ${w}` : `❓ 없음 / 見つかりません: ${w}`);
  }
  const add = arg.match(/^(.+?)\s*(=|>)\s*(.+)$/);
  if (!add) return R('형식 / 形式: `!단어 섹시상 = セクシーさん` · `!단어 레포 > REPO`');
  let [, a, op, b] = add;
  a = unquote(a); b = unquote(b);
  if (!a || a.length > 40 || b.length > 40) return R('❌ 40자 이내 / 40文字以内');
  if (op === '=') {
    if (!HAS_KO.test(a) && HAS_KO.test(b)) [a, b] = [b, a];
    upsertTerm(a, b, by); upsertTerm(b, a, by);
  } else upsertTerm(a, b, by);
  saveTerms();
  return R(`✅ 등록 / 登録: ${a} ${op === '=' ? '↔' : '→'} ${b}`);
}

function politeOf(text, target) {
  const polite = target === 'JA'
    ? /(요|니다|니까|세요|십시오|죠)(?=[\s!?.~～ㅋㅎㅠㅜ^]|$)/.test(text.replace(/(?<=[세네]|[가-힣][어아예나고와군데])여(?![가-힣A-Za-z0-9])/g, '요').replace(/(?<=[해돼줘아어세죠네게래워와봐져때듯])용(?![가-힣A-Za-z0-9])/g, '요').replace(/니다용(?![가-힣A-Za-z0-9])/g, '니다').replace(/(?<=[가-힣])니당(?![가-힣A-Za-z0-9])/g, '니다').replace(/(?<=드)려용(?![가-힣A-Za-z0-9])/g, '려요')) // YONG_YO2: ~용 어미도 존댓말로 봐서 formality prefer_more
    : /(です|ます|でした|ました|ません|ください)/.test(text);
  return polite ? 'prefer_more' : 'prefer_less';
}

function srcLang(text, target) {
  if (target === 'JA' && /[가-힣]/.test(text)) return { source_lang: 'KO' };
  if (target === 'KO' && /[ぁ-んァ-ヶ一-龠]/.test(text)) return { source_lang: 'JA' };
  return {};
}


// ───────── LLM_TRANSLATE: GPT 번역 (월 예산 넘거나 실패하면 DeepL) ─────────
const LLM_FILE = path.join(__dirname, 'llm-usage.json');
const LLM = {
  model: () => process.env.OPENAI_MODEL || 'gpt-6-luna',
  priceIn: () => +(process.env.LLM_PRICE_IN || 0.10),    // $ / 1M 입력 토큰
  priceOut: () => +(process.env.LLM_PRICE_OUT || 0.50),  // $ / 1M 출력 토큰
  yen: () => +(process.env.LLM_USDJPY || 165),           // 세금·수수료 포함 넉넉하게
  budget: () => +(process.env.LLM_BUDGET_YEN || 500),
  maxLen: 200,                                           // 이보다 긴 글은 DeepL
  timeout: 6000,                                         // LLM_FAST: 추론 끄면 보통 1~2초. 넘으면 DeepL
};
const monthKey = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
let llmUse = { month: monthKey(), usd: 0, calls: 0, fallback: 0, mode: 'auto' };
try { llmUse = { ...llmUse, ...JSON.parse(fs.readFileSync(LLM_FILE, 'utf8')) }; } catch {}
function llmState() {
  if (llmUse.month !== monthKey()) llmUse = { month: monthKey(), usd: 0, calls: 0, fallback: 0, mode: llmUse.mode || 'auto', reason: llmUse.reason || '', total: llmUse.total || 0, wk: llmUse.wk || { usd: 0, calls: 0, fallback: 0 } };
  return llmUse;
}
const saveLlm = () => { try { fs.writeFileSync(LLM_FILE, JSON.stringify(llmUse)); } catch {} };
const llmYen = () => llmState().usd * LLM.yen();

const SLANG_GLOSS = [
  [/(?<![ㄱ-ㅎ])ㅎㅇ(?![ㄱ-ㅎ])/, 'ㅎㅇ = 하이 (hi, NOT laughter) → やほ / こんちは'],   // GPT_HI: 끝에 ふふ 붙음 (4건)
  [/(?<![가-힣])존아(?![가-힣])/, '존아 = 좋은 아침 (good morning) → おはよう / 좋은 아침'],   // JONA2
  [/(?<![가-힣/])야생(?! *(?:동물|포켓몬|몬스터|몹|짐승|버섯|늑대|고양이|곰|말|새|멧돼지))/, '야생 = Minecraft survival world (NOT 野生) → サバイバル'],   // GPT_YASAENG: 20건
  [/(?<![가-힣])철(?:좀|은|이|을|로|도)?(?![가-힣])(?! *(?:좀 *)?(?:들|드|없))/, '철 = iron (Minecraft) → 鉄'],   // GPT_CHEOL
  [/(?<![가-힣])철좀 *있/, '철 = iron (Minecraft) → 鉄'],
  [/(?<![가-힣])마크(?:중(?!학|고)|사[셧셨]|샀|(?![가-힣]))/, '마크 = Minecraft → マイクラ'],   // GPT_MAIKURA
  [/(?<![가-힣])나비 *(?:를 *)?뽑/, '나비 = butterfly (gacha prize) → 蝶'],   // GPT_NABI
  [/(?<![가-힣])조아(?![가-힣])/, '조아 = 좋아 (good/nice) → いいね'],
];
function llmGlossary(text, target) {
  const lines = [];
  for (const { from, to } of TERMS) if (text.includes(from)) lines.push(`${from} → ${to}`);
  for (const [re, line] of SLANG_GLOSS) if (re.test(text)) lines.push(line);   // JONA: 자주 틀리는 줄임말·오타를 GPT에도
  for (const [ko, jas] of namePairs) {
    if (target === 'JA' && text.includes(ko)) lines.push(`${ko} → ${jas[0]} (name)`);
    if (target === 'KO') for (const ja of jas) if (text.includes(ja)) lines.push(`${ja} → ${ko} (name)`);
  }
  return [...new Set(lines)].slice(0, 30);
}

// GPT_JUNK3: GPT 출력 끝에 원문에 없는 ♀♀♀, 칸나다/키릴 문자, 영단어 조각(verter, dog, too)이 붙는 문제
// GPT_SPAM: 끝에 중국어 스팸(人片在线观看, 彩神争霸)이 붙음 (2건). 일본어에서 안 쓰는 한자(Shift_JIS에 없음)나 스팸 단어가 든 한자 덩어리를 뗌
const JP_KANJI = (() => {
  const d = new TextDecoder('shift_jis'), set = new Set();
  for (let a = 0x81; a <= 0xfc; a++) if (a < 0xa0 || a >= 0xe0) for (let b = 0x40; b <= 0xfc; b++) for (const c of d.decode(Uint8Array.of(a, b))) set.add(c);
  return set;
})();
const SPAM_RE = /争霸|彩神|时时彩|在线|观看/;
function deSpam(out, text) {
  const o = out.replace(/\s*[一-鿿]{2,}\s*$/, (m) => {
    const k = m.trim();
    return !text.includes(k) && (SPAM_RE.test(k) || [...k].some((c) => !JP_KANJI.has(c))) ? '' : m;
  });
  if (SPAM_RE.test(o) && !SPAM_RE.test(text)) throw new Error('스팸 문구가 섞임');
  return o;
}
function deJunk(out, text) {
  let o = deSpam(out, text);
  if (!/[\u0900-\u0DFF]/.test(text)) o = o.replace(/[\u0900-\u0DFF]+/g, '');
  if (!/[\u0400-\u052F]/.test(text)) o = o.replace(/[\u0400-\u052F]+/g, '');
  if (!/#/.test(text)) o = o.replace(/(?:#[+]?){2,}\s*$/, ''); // GPT_JUNK4: 끝에 #+#+#+#+
  if (!/[♀♂]/.test(text)) o = o.replace(/[♀♂]{2,}\s*$/, '');
  if (!/[A-Za-z]/.test(text)) o = o.replace(/(?<=[ぁ-んァ-ヶ一-龠ー가-힣])\s*(?!bot$|w+$)[a-z]{3,}$/, '');
  return o.trim() || out;
}
async function llmTranslate(text, target) {
  const st = llmState();
  if (!process.env.OPENAI_API_KEY || st.mode === 'deepl' || text.length > LLM.maxLen) return null;
  if (llmYen() >= LLM.budget()) return null;
  const toJA = target === 'JA';
  let pron = PRONOUNS[authorFor.get(text)] ?? (process.env.DEFAULT_PRONOUN || '私');
  if (pron === 'keep') pron = null;
  const gloss = llmGlossary(text, target);
  // CTX_LEAK: 「아」 같은 아주 짧은 말에 문맥을 주면 GPT가 문맥(앞사람 말)까지 번역해버림 → 짧으면 문맥 안 줌
  const ctx = text.replace(/\s+/g, '').length <= 4 ? '' : contextFor.get(text);
  const sys = [
    `You translate casual Discord chat between Korean and Japanese friends into natural ${toJA ? 'Japanese' : 'Korean'}.`,
    'Rules:',
    toJA ? '- Keep the speaker\'s register: 반말 → タメ口, 존댓말(요/니다) → です・ます. Sound like a real young person chatting, not a textbook.'
         : '- Keep the speaker\'s register: タメ口 → 반말, です・ます → 존댓말(요). Sound like a real young Korean chatting, not a textbook.',
    toJA ? '- ㅋㅋ → w (more ㅋ = more w), ㅎㅎ → ふふ, ㅠㅠ/ㅜㅜ → 😭. Interpret Korean slang, abbreviations and 초성 by meaning.'
         : '- w/ｗ/草 → ㅋㅋ, (笑) → ㅋㅋ, ぴえん → ㅠㅠ. Interpret Japanese net slang by meaning.',
    toJA ? '- Add w ONLY if the message itself has ㅋ (or ㅎㅎ→ふふ). Never add w, 笑 or 草 on your own.'   // NO_EXTRA_W
         : '- Add ㅋ ONLY if the message itself has w/ｗ/草/笑. Never add ㅋㅋ on your own.',
    '- Honorifics on names: 상/씨/님 ↔ さん, 짱 ↔ ちゃん, 쿤 ↔ くん.',
    toJA && pron ? `- The speaker refers to themself as 「${pron}」. Use 「${pron}」 for first person (not 僕/俺 unless that is it).` : '',
    '- Keep emojis, URLs, @mentions, <...> tags, game titles and English words as they are.',
    /[.][/][^ ]/.test(text) ? '- Tokens starting with ./ are game commands (e.g. ./집, ./친구이동). Copy them exactly as written, never translate them, even into Hangul.' : '',   // GPT_CMD
    toJA ? '' : '- Write Korean in Hangul only. Never leave kanji/hanja (e.g. 奇妙한 ✗ → 이상한 ✓).',   // KO_NO_KANJI
    gloss.length ? '- Glossary (must use):\n' + gloss.map((g) => '  ' + g).join('\n') : '',
    toJA ? '- Do not add meaning the message does not have (e.g. そろそろ, もう, 今日は, reasons, softeners) and do not drop nuance: particles like 은/는 (contrast) and 도 matter (e.g. 집은 가야 해 → 家には帰らなきゃ, not そろそろ帰らなきゃ).' : '',   // NO_ADD_MEANING
    '- Previous messages are context only. Translate ONLY the message. Output only the translation, no quotes or notes.',
  ].filter(Boolean).join('\n');
  const user = (ctx ? `[previous messages]\n${ctx}\n\n` : '') + `[message]\n${text}`;

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), LLM.timeout);
  const t0 = Date.now();
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: LLM.model(), messages: [{ role: 'system', content: sys }, { role: 'user', content: user }], ...(LLM.noReasoningParam ? {} : { reasoning_effort: process.env.LLM_REASONING || 'none' }), max_completion_tokens: 600 }),   // LLM_FAST: 번역에 추론(생각) 불필요 → 빠르고 싸게
      signal: ac.signal,
    });
    const j = await res.json().catch(() => ({}));
    st.wk = st.wk || { usd: 0, calls: 0, fallback: 0 };
    if (j.usage) {
      const c = ((j.usage.prompt_tokens || 0) * LLM.priceIn() + (j.usage.completion_tokens || 0) * LLM.priceOut()) / 1e6;
      st.usd += c; st.total = (st.total || 0) + c; st.wk.usd += c;
    }
    if (!res.ok) {   // LLM_QUOTA_SWITCH
      if (res.status === 400 && /reasoning/i.test(j.error?.message || '')) { LLM.noReasoningParam = true; console.log('[llm] 이 모델은 reasoning_effort 미지원 → 다음부터 안 보냄'); }
      if (res.status === 401 || res.status === 403 || j.error?.code === 'insufficient_quota' || j.error?.type === 'insufficient_quota') {
        st.mode = 'deepl'; st.reason = res.status === 401 || res.status === 403 ? '키 오류' : '크레딧 소진';
        console.log(`[llm] ${st.reason} → 이제부터 DeepL만 사용`);
      }
      throw new Error(`OpenAI HTTP ${res.status} ${j.error?.message || ''}`.slice(0, 200));
    }
    let out = String(j.choices?.[0]?.message?.content || '').trim().replace(/^\[?message\]?\s*/i, '').replace(/^["「『](.*)["」』]$/s, '$1').trim();
    out = out.replace(/】【/g, '').replace(/[\u0A80-\u0AFF]+/g, '').replace(/[\u{40000}-\u{10FFFF}]/gu, '').replace(/\t[^\n]*$/, '').replace(/ *:?(?:BEGIN:|END:)?VEVENT *$/, '').trim();   // GPT_JUNK2: 끝 :VEVENT 쓰레기. GPT_JUNK: 끝에 】【·ેણ·사용자영역 문자·탭+잡음 붙는 문제
    out = deJunk(out, text);
    if (!out) throw new Error('빈 응답');
    // CTX_LEAK: 원문보다 줄이 늘었거나 터무니없이 길면 문맥까지 번역한 것 → DeepL로
    const lines = (x) => x.split('\n').filter((l) => l.trim()).length;
    if (lines(out) > lines(text) || out.replace(/\s+/g, '').length > Math.max(20, text.replace(/\s+/g, '').length * 4)) throw new Error('문맥까지 번역함');
    const cmds = text.match(/[.][/][가-힣]+/g) || [];   // GPT_CMD: ./명령어를 번역하면 게임에서 못 쓰므로 원문 그대로 없으면 DeepL로 (18건)
    if (toJA && cmds.some((c) => !out.includes(c))) throw new Error('명령어가 바뀜');
    if (toJA && /[가-힣]{2,}/.test(out.replace(/<[^>]+>/g, '').replace(/[.][/][가-힣]+(?: (?:나가기|생성|경계|초대|수락|거절|목록)(?![가-힣]))?/g, ''))) throw new Error('한국어가 남음');
    if (!toJA && /[ぁ-ん]{2,}/.test(out)) throw new Error('일본어가 남음');
    if (!toJA && (out.replace(/<[^>]+>/g, '').match(/[一-龠々]+/g) || []).some((k) => !text.includes(k))) throw new Error('한자가 남음');   // KO_NO_KANJI: '奇妙한' 같은 한자 섞인 한국어 → DeepL
    st.calls++; st.wk.calls++;
    st.ms = (st.ms || 0) + (Date.now() - t0); st.n = (st.n || 0) + 1;   // 평균 응답 시간
    // NO_EXTRA_W: 원문에 웃음이 없는데 GPT가 끝에 w/ㅋ를 붙이면 뗌
    if (toJA && !/[ㅋㅎ]|[가-힣]*[킄큭캬]|lol|LOL/.test(text) && !/[wｗ]/.test(text)) out = out.replace(/(?<![A-Za-z])\s*[wｗ]+(?=[!！?？～~。]*$)/gm, '').replace(/[（(]笑[)）]$/gm, '');
    if (!toJA && !/[wｗ草笑]|ワロ/.test(text)) out = out.replace(/\s*ㅋ+(?=[!?~.]*$)/gm, '');
    return toJA && pron ? out.replace(/(僕|俺|ボク|オレ)(ら|たち|達)/g, pron + 'たち').replace(/僕|俺|ボク|オレ/g, pron) : out;
  } catch (e) {
    st.fallback++; if (st.wk) st.wk.fallback++;
    throw e;
  } finally { clearTimeout(timer); saveLlm(); }
}

async function handleLlmCommand(m, arg) {
  const R = (content) => m.reply({ content, allowedMentions: { repliedUser: false } });
  const st = llmState();
  if (/^(gpt|auto|deepl)$/i.test(arg)) {
    if (m.guild?.ownerId !== m.author.id) return R('❌ 서버 주인만 / サーバー主のみ');
    st.mode = /deepl/i.test(arg) ? 'deepl' : 'auto'; st.reason = st.mode === 'deepl' ? '수동' : ''; saveLlm();
    return R(`✅ 번역 모드 / 翻訳モード: ${st.mode === 'deepl' ? 'DeepL 고정' : 'GPT (한도 넘으면 DeepL)'}`);
  }
  const over = llmYen() >= LLM.budget();
  const now = !process.env.OPENAI_API_KEY ? 'DeepL (OpenAI 키 없음)' : st.mode === 'deepl' ? `DeepL (고정${st.reason ? ': ' + st.reason : ''})` : over ? 'DeepL (이번 달 한도 도달)' : `GPT (${LLM.model()})`;
  return R(`🌐 **번역 상태 / 翻訳ステータス** (${st.month})\n` +
    `지금 / 現在: ${now}\n` +
    `이번 달 / 今月: 약 ${llmYen().toFixed(1)}엔 / ${LLM.budget()}엔 · GPT ${st.calls}회 · DeepL 대체 ${st.fallback}회` + (st.n ? ` · 평균 ${(st.ms / st.n / 1000).toFixed(1)}초` : '') + '\n' +
    `-# 서버 주인: \`!번역상태 deepl\` (DeepL 고정) · \`!번역상태 gpt\` (다시 GPT)`);
}

const TR_LOG_FILE = path.join(__dirname, 'tr-log.jsonl');
// TR_GUILDS: 다른 서버 대화는 비교 기록(테스트 채널·tr-log)에 안 남김
const { AsyncLocalStorage } = require('async_hooks');
const trCtx = new AsyncLocalStorage();
const noCompare = (fn) => trCtx.run({ noCmp: true }, fn);
async function logCompare(text, target, gpt) {
  if (trCtx.getStore()?.noCmp) return;
  const ch = process.env.TR_CMP_CHANNEL || process.env.TR_TEST_CHANNEL; // CMP_CH: 비교 글은 로그 채널로
  if (process.env.TR_LOG !== '1' && !ch) return;
  try {
    const deepl = await translate(text, target, true);
    // CMP_NORM: 마침표/띄어쓰기/문장부호만 다르면 같은 번역으로 본다
    const norm = (x) => String(x).normalize('NFKC').replace(/[\s\p{P}~ー\p{Extended_Pictographic}\u200d\ufe0f]/gu, ''); // CMP_NORM2: ~, ー, 이모지 차이도 무시
    if (!deepl || norm(deepl) === norm(gpt)) return;
    if (ch && clientRef) {
      const c = await clientRef.channels.fetch(ch).catch(() => null);
      if (c) c.send({ content: `> ${text.slice(0, 300)}
🤖 GPT: ${gpt}
📘 DeepL: ${deepl}`.slice(0, 1900), allowedMentions: { parse: [] } }).catch(() => {});
    }
    if (process.env.TR_LOG !== '1') return;
    const now = Date.now();
    let lines = [];
    try { lines = fs.readFileSync(TR_LOG_FILE, 'utf8').split('\n').filter(Boolean); } catch {}
    lines = lines.filter((l) => { try { return now - JSON.parse(l).t < 14 * 86400e3; } catch { return false; } });
    lines.push(JSON.stringify({ t: now, to: target, src: text, gpt, deepl }));
    fs.writeFileSync(TR_LOG_FILE, lines.slice(-1500).join('\n') + '\n');
  } catch (e) { console.error('[tr-log]', e.message); }
}

async function translate(text, target, _deeplOnly) {
  if (!target && detectFn) target = detectFn(text);
  target = String(target || '').toUpperCase().startsWith('JA') ? 'JA' : 'KO';
  let s = mapOutside(text, escXml);
  s = applyTerms(s);
  if (target === 'JA') s = s.replace(/<[/]x>상(?=[이은는도가의랑을를]?(?![가-힣]))/g, 'さん</x>'); // TERM_SANG: 단어장 이름 + 상(햄찌상)이 賞으로 (2건)
  s = mapOutside(s, (p) => (target === 'JA' ? preKO(p) : preJA(p)));
  s = protectPlainNames(s, target).replace(/<\/x><x>/g, '');
  if (onlyProtected(s)) return unescXml(stripTags(s));
  const viaLlm = _deeplOnly ? null : await llmTranslate(text, target).catch((e) => { console.error('[llm] DeepL로 대체:', e.message); return null; });
  if (viaLlm) { logCompare(text, target, viaLlm); return viaLlm; }

  const body = { text: [s], target_lang: target, ...srcLang(text, target), tag_handling: 'xml', ignore_tags: ['x'], formality: politeOf(text, target) };
  const ctx = contextFor.get(text);
  if (ctx) body.context = escXml(ctx); // CTX_ESC: tag_handling xml이면 context도 XML로 읽어서, <:이모지:>나 & 있으면 400

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 15000);
  try {
    const res = await fetch('https://api-free.deepl.com/v2/translate', {
      method: 'POST',
      headers: { Authorization: `DeepL-Auth-Key ${process.env.DEEPL_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ac.signal,
    });
    if (!res.ok) throw new Error(`DeepL HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 150)}`); // DL400: 원인 보려고 응답 본문 일부
    const j = await res.json();
    let out = unescXml(stripTags(j.translations[0].text)).trim();
    if (!out) { // DL_EMPTY: 태그 섞인 짧은 문장에 DeepL이 빈 문자열을 줄 때가 있어서, 태그 없이 원문으로 한 번 더
      const r2 = await fetch('https://api-free.deepl.com/v2/translate', {
        method: 'POST',
        headers: { Authorization: `DeepL-Auth-Key ${process.env.DEEPL_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, text: [escXml(text)] }),
        signal: ac.signal,
      });
      if (r2.ok) out = unescXml(stripTags((await r2.json()).translations[0].text)).trim();
      if (!out) throw new Error('DeepL 빈 응답');
    }
    if (target === 'JA') out = out.replace(/([一-龠々ァ-ヶー])だ(?=[。！!]?$)/gm, '$1'); // DA_END: 명사+だ로 끝나는 딱딱한 말투 정리
    if (target === 'JA') out = out.replace(/人[はが]?いるか([？?])(?=$)/gm, '人いる$1'); // RECRUIT_IRU: 모집 끝 "~人はいるか？" 딱딱함 → "~人いる？"
    return applyPronoun(out, target, text);
  } finally { clearTimeout(timer); }
}

const llmShared = {   // LLM_SHARED: ask.js 가 번역과 같은 OpenAI 크레딧·월 한도를 같이 씀
  LLM, state: llmState, save: saveLlm, yen: llmYen,
  charge(usage) {
    const st = llmState(); if (!usage) return 0;
    const c = ((usage.prompt_tokens || 0) * LLM.priceIn() + (usage.completion_tokens || 0) * LLM.priceOut()) / 1e6;
    st.wk = st.wk || { usd: 0, calls: 0, fallback: 0 }; st.ask = st.ask || { usd: 0, calls: 0 };
    st.usd += c; st.total = (st.total || 0) + c; st.wk.usd += c; st.ask.usd += c;
    saveLlm(); return c;
  },
  disable(reason) { const st = llmState(); st.mode = 'deepl'; st.reason = reason; saveLlm(); console.log(`[llm] ${reason} → 이제부터 DeepL만 사용`); },
};
// VTR_CTX: 음성 통역이 직전 발화를 번역 문맥으로 넘김
const setContext = (text, ctx) => { if (!ctx) return; contextFor.set(text, ctx); if (contextFor.size > 300) contextFor.delete(contextFor.keys().next().value); };
module.exports = { deJunk, attach, translate, setContext, TERM_PAIRS, llmShared, noCompare, postFix: (out, target, src) => (typeof applyPronoun === 'function' ? applyPronoun(out, target, src) : out) };
// WARNFIX: ready -> clientReady
