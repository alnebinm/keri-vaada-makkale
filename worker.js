// Keri Vaada Makkale — Cloudflare Worker version.
// Same API and game rules as server.js, but room state lives in a
// Durable Object so it is consistent across requests on the free plan.
import FILMS_CJS from './films.js';
import IMPOSTER_WORDS_CJS from './imposter-words.js';
import MINI_DATA_CJS from './mini-games.js';
import PROVE_CJS from './prove-categories.js';
import PARA_CJS from './para-words.js';
import KERALA_PLACES_CJS from './kerala-places.js';
const KERALA_PLACES = KERALA_PLACES_CJS.default || KERALA_PLACES_CJS;
const PROVE_CATEGORIES = PROVE_CJS.default || PROVE_CJS;
const PARA_WORDS = PARA_CJS.default || PARA_CJS;
const MINI_DATA = MINI_DATA_CJS.default || MINI_DATA_CJS;
const IMPOSTER_WORDS = IMPOSTER_WORDS_CJS.default || IMPOSTER_WORDS_CJS;
import INDEX_HTML from './public/index.html';
import MANIFEST from './public/manifest.webmanifest';
import ADMIN_MANIFEST from './public/admin.webmanifest';
import ICON_SVG from './public/icon.svg';
import ICON_180 from './public/icon-180.png';
import ICON_512 from './public/icon-512.png';
import ADMIN_ICON_180 from './public/admin-icon-180.png';
import ADMIN_ICON_512 from './public/admin-icon-512.png';
import OPEN_MP3 from './public/keri-vaada-open.mp3';
import START_MP3 from './public/keri-vaada-start.mp3';
import WINNER_MP3 from './public/keri-vaada-winner.mp3';
import LOFI_MP3 from './public/keri-vaada-lofi.mp3';
import KERALA_BG from './public/kerala-bg.webp';
import AVATARS_NEW from './public/avatars-new.webp';
import GAME_ICON_KERI from './public/game-icons/keri.webp';
import GAME_ICON_IMPOSTER from './public/game-icons/imposter.webp';
import GAME_ICON_DIALOGUE from './public/game-icons/dialogue.webp';
import GAME_ICON_WHISPERS from './public/game-icons/whispers.webp';
import GAME_ICON_PERU from './public/game-icons/peru.webp';
import GAME_ICON_WINK from './public/game-icons/wink.webp';
import GAME_ICON_HIGHER from './public/game-icons/higher.webp';
import GAME_ICON_PROVE from './public/game-icons/prove.webp';
import GAME_ICON_PARA from './public/game-icons/para.webp';
import GAME_ICON_TOURNAMENT from './public/game-icons/tournament.webp';
import GAME_ICON_DUEL from './public/game-icons/duel.webp';

const FILMS = FILMS_CJS.default || FILMS_CJS;

// Dedupe film pools by title
for (const k of Object.keys(FILMS)) {
  const seen = new Set();
  FILMS[k] = FILMS[k].filter(f => !seen.has(f.title.toLowerCase()) && seen.add(f.title.toLowerCase()));
}

const COMMENTARY = {
  start: ["Keri vaada makkale! Show thudangam!", "Lights, camera... abhinayam!", "Ellavarum ready aano? Padam pidicho!"],
  correct: ["Adipoli! Team super aanu!", "Kidu! Ithaanu abhinayam!", "Poli sanam! Point urappu!", "Ente ponno, entha oru guess!"],
  wrong: ["Ayyo! Athalla makkale!", "Close aanu... pakshe alla!", "Enthuva ithu? Veendum try cheyyu!"],
  timeout: ["Samayam kazhinju! Ayyo paavam!", "Time up! Steal chance varunnu!", "Buzzer adichu! Ini matte teaminte chance!"],
  steal: ["Steal cheytho? Kalakki!", "Mattoru team point thookki!", "Ayyo, point poyi makkale!"],
  pass: ["Pass cheythu! Paavam actor!", "Ariyilla alle? Saramilla, next!"],
  swap: ["Swap! Puthiya padam varunnu!", "Aa padam venda, vere onnu!"],
  super: ["SUPER ROUND! Double points makkale!", "Ippo kalichaal double! Keri vaada!"],
  winner: ["Champions! Keri vaada makkale, cup edutho!", "Vijayikal ethiyirikkunnu! Adipoli!"],
};
const pick = a => a[Math.floor(Math.random() * a.length)];

const PUNISHMENTS = [
  '🎤 Oru Malayalam paattu abhinayichu paadanam!',
  '🕺 Jayichavar parayunna dialogue-inu dance cheyyanam!',
  '☕ Ellavarkkum chaaya undakki kodukkanam!',
  '📸 Jayichavarude koode funny pose photo eduthu status idanam!',
  '🎭 Oru famous scene abhinayikkanam — aarum chirikkan paadilla!',
  '🗣️ Oru minute English-il mathram samsarikkanam!',
  '👑 Jayichavare "Maha Rajavu" ennu vilichu salute cheyyanam!',
  '🍋 Oru naranga kashnam mukham maattathe kazhikkanam!',
  '🙏 Winners-ine kandu kai kooppi "Annaaaa!" ennu vilikkanam!',
  '🐒 Jayichavar parayunna mrigathe anukarikkanam!',
  '💪 Team orumichu 20 squats cheyyanam!',
  '🍿 Jayichavarkku snacks serve cheyyanam!',
  '🔤 English alphabet thirichu parayan shramikkanam!',
  '💐 Winners-inu poomaala idunna pole abhinayichu swagatham parayanam!',
  '🩳 Mundu madakki mass style-il oru round nadakkanam!',
  '☕ Chayakkada order acting — "Oru kattan, randu parippuvada!" style-il!',
  '🎫 Bus conductor aayi "Ticket ticket, munnottu keru!" ennu abhinayikkanam!',
  '🛺 Auto driver aayi horn adichu "Chetta, evidekka?" ennu chodikkkanam!',
  '🎙️ Winners-inu oru radio jockey style-il intro kodukkanam!',
  '🦸 Superhero pose-il ninnu oru dialogue parayanam!',
  '🍌 Pazham kazhikkunna pole slow-motion acting cheyyanam!',
  '📣 Ellavarudeyum peru vilichu oru cheer undaakkanam!',
  '🎩 Magic show pole oru sadhanam disappear cheyyunna acting!',
  '🐘 Aana nadakkunna pole muriyil oru round nadakkanam!',
  '🎬 Winners parayunna scene trailer voice-il announce cheyyanam!',
];
const NAUGHTY_WHEEL = [
  '🌶️ Winners choose cheyyunna partner-ude aduthu ninnu slow dance — kannil nokki, chirikkaathe! (sammathathode mathram)',
  '🌶️ Partner-ude cheviyil ettavum hot romantic dialogue whisper cheyyanam, ellavarum reaction kaananam!',
  '🌶️ Winners-il oraalkku shoulder + neck massage 1 minute kodukkanam! (sammathathode mathram)',
  '🌶️ Partner-inu snack vaayil vechu kodukkanam — kai upayogikkaathe alla, style-il! (sammathathode mathram)',
  '🌶️ First kiss scene abhinayikkanam partner-ude koode — close aayi, pakshe kiss venda! (sammathathode mathram)',
  '🌶️ Ellaa winners-inum oru wink + flying kiss, ettavum seductive style-il!',
  '🌶️ Ninte crush type full details parayanam — look, style, enthaanu attract cheyyunnathu!',
  '🌶️ Winners-il oraalodu knee-il irunnu filmy proposal, ring illathe thanne!',
  '🌶️ Partner-ude kai pidichu 1 minute kannil nokkanam — aadyam chirikkunnavan tholkum! (sammathathode mathram)',
  '🌶️ Winners-il oraalude ettavum hot aaya kaaryam loud aayi parayanam!',
  '🌶️ Item dance style-il full energy dance — ellavarum kai adikkanam!',
  '🌶️ Partner-e nokki oru romantic paattu paadanam, aduthu chennu ninnu!',
  '🌶️ First date-il impress cheyyan cheytha pole oru scene abhinayikkanam!',
  '🌶️ Winners parayunna perinodu oru love letter urakke vaayikkanam — expressionode!',
  '🌶️ Phone gallery-ile ettavum embarrassing photo ellavareyum kaanikkanam! (nee choose cheyyunnathu mathram)',
  '🌶️ Partner-ude koode romantic pose photo — aduthu ninnu, heart pose! (sammathathode mathram)',
  '🌶️ Kai pidichu slow walk cheythu oru romantic dialogue parayanam! (sammathathode mathram)',
  '🌶️ Winners-inu oru hot compliment oro aalkkum — kannil nokki parayanam!',
  '🌶️ Winners-il oraale nokki slow wink + smile, 10 second kannil nokkanam!',
  '🌶️ Partner-inu oru romantic nickname ittu ellavarudeyum munnil vilikkanam! (sammathathode mathram)',
  '🌶️ Filmy style-il partner-inte kai pidichu oru love dialogue parayanam! (sammathathode mathram)',
  '🌶️ Winners-inu oro aalkkum oru flirty compliment, blush aavunna style-il!',
  '🌶️ Partner-e nokki oru romantic paattinte 2 lines paadanam!',
  '🌶️ First date scene abhinayikkanam — nervous smile, kai virakkal ellam!',
  '🌶️ Winners choose cheyyunna aalodu knee-il irunnu funny proposal cheyyanam!',
  '🌶️ Partner-inte aduthu ninnu heart pose photo edukkanam! (sammathathode mathram)',
  '🌶️ Oru love letter vaayikkunna pole expression-ode vaayikkanam!',
  '🌶️ Ellaa winners-inum flying kiss, ettavum filmy style-il!',
  '🌶️ Partner-ude kannil nokki 30 second chirikkaathe nilkkanam! (sammathathode mathram)',
  '🌶️ Ninte crush type-ine kurichu oru mini speech, ellavarum kelkkanam!',
];
const TRUTH_DARE = {
  truth: {
    funny: [
      "🤔 Nee cheytha ettavum naanakkedulla kaaryam enthaanu?",
      "🤔 Kallam paranju pidikkappetta oru sambhavam parayoo!",
      "🤔 Ninte ettavum valiya pedi enthaanu?",
      "🤔 Phone-il ettavum kooduthal samayam chelavakkunna app ethaanu?",
      "🤔 Aarum ariyatha ninte oru rahasya kazhivu parayoo!",
      "🤔 School-il cheytha ettavum valiya kusrithi enthaayirunnu?",
      "🤔 Nee ettavum kooduthal thavana kanda cinema ethaanu?",
      "🤔 Urakkathil samsarikkkarundo? Enthaana paranjathu?",
      "🤔 Ninte ettavum mosham fashion style ethaayirunnu?",
      "🤔 Aareyenkilum thettidharichu message ayachittundo?",
      "🤔 Ninakku ettavum ishtamillatha bhakshanam ethaanu? Enthukondu?",
      "🤔 Oru divasam adrishyanaayaal aadyam enthu cheyyum?",
      "🤔 Chayakkadayil ettavum kooduthal order cheyyunnathu enthaanu?",
      "🤔 Bus-il urangi stop miss aayittundo? Katha parayoo!",
      "🤔 Ninte phone wallpaper enthaanu? Enthukondu athu?",
      "🤔 Nee ettavum kooduthal chiricha sambhavam enthaanu?",
      "🤔 Oru divasam full phone illathe irunnaal enthu cheyyum?",
      "🤔 Ninte ettavum valiya thallu ethaayirunnu?",
      "🤔 Aarum kaanathe cheyyunna oru funny habit parayoo!",
      "🤔 Nee ettavum kooduthal thavana maranna sadhanam enthaanu?",
      "🤔 School/college-il ettavum funny aaya teacher aaraayirunnu?",
      "🤔 Oru lottery adichaal aadyam enthu vaangum?",
      "🤔 Ninte ettavum mosham cooking experience parayoo!",
      "🤔 Aareyenkilum kandu aal maari poyi samsaarichittundo?",
      "🤔 Nee ettavum kooduthal paadiya paattu ethaanu?",
      "🤔 Ippol crush ulla aal aaraanu? Peru parayaathe clues tharoo!",
      "🤔 Aadyam crush aaya aal ippol evideyaanu? Ippozhum orma undo?",
      "🤔 Date-il poyi ettavum mosham aaya experience parayoo!",
      "🤔 Aarenkilum propose cheythappol enthu marupadi koduthu? Katha parayoo!",
      "🤔 Celebrity crush aaraanu, enthukondu avar thanne?",
      "🤔 Oru love letter / message ayachittu regret cheythittundo? Enthaayirunnu?",
      "🤔 Romantic paattu kelkkumbol aareya orma varunnathu? Katha undo?",
      "🤔 Dream date full plan parayoo — evide, enthu, engane end aavum?",
      "🤔 Kannil nokki samsaarikkan pattatha aal aaraanu, enthukondu?",
      "🤔 Secret aayi stalk cheytha profile undo? Aaraanu, enthukondu?",
      "🤔 Oru aalude aduthu irikkumbol butterflies varunna feeling undayittundo?",
      "🤔 Aadyam aayi butterflies thonniya aal aaraanu, enthaayirunnu sambhavam?",
      "🤔 Ninte ettavum romantic aaya oru orma parayoo!",
      "🤔 Oru aalude enthu kaaryam aanu ninne ettavum attract cheyyunnathu?",
      "🤔 Crush-inodu parayaan pattathe poya oru kaaryam enthaanu?",
      "🤔 Ettavum nalla compliment kittiyathu eppolaayirunnu, aaraanu paranjathu?",
      "🤔 Date-inu pokaan ettavum ishtamulla sthalam evideyaanu, enthukondu?",
      "🤔 Oru romantic message ayachittu reply kaathirunna katha parayoo!",
      "🤔 Kannil nokki samsaarikkumbol nervous aavunna aal undo?",
      "🤔 Ninte dream partner-inte 3 qualities parayoo!",
      "🤔 Aarenkilum ninne blush aakkiya oru moment parayoo!",
      "🤔 Ettavum ishtamulla romantic paattu ethaanu, aareya orma varunnathu?",
      "🤔 Oru aalude chiri kandu crush aayittundo? Katha parayoo!",
      "🤔 Secret aayi ishtam thonniya oru aale kurichu clues tharoo!",
      "🤔 Ivide ullavaril ettavum nalla date partner aaraavum, enthukondu?",
    ],
    naughty: [
      "🔥 First kiss full details parayoo — evide, eppol, engane aayirunnu, embarrassing aayirunno?",
      "🔥 Ettavum embarrassing romantic moment enthaanu — full katha parayoo!",
      "🔥 Phone-il aarum kaanaruthu ennu karuthunna oru secret enthaanu?",
      "🔥 Ninte ettavum valiya turn-on enthaanu — chiri, kannu, shabdam, style?",
      "🔥 Ettavum hot aayi thonniya cinema scene ethaanu, enthukondu?",
      "🔥 Ivide ullavaril aareyenkilum kiss cheyyan thonniyittundo?",
      "🔥 Ninte secret fantasy entha?",
      "🔥 Ninte ettavum romantic aaya private moment entha?",
      "🔥 Ninte phone-il ettavum flirty chat aarumayi aanu?",
      "🔥 Ninte ettavum bold aaya romantic move enthaayirunnu?",
      "🔥 Who in this room would you sleep with if you were both single?",
      "🔥 Have you ever been attracted to your partner's friend?",
      "🔥 What's your most forbidden fantasy?",
      "🔥 Have you ever had a one-night stand?",
      "🔥 What's the longest you've gone without intimacy?",
      "🔥 Have you ever pretended to enjoy a kiss?",
      "🔥 Have you ever been intimate somewhere you could have been caught?",
      "🔥 What's your biggest bedroom turn-off?",
      "🔥 Have you ever fantasised about someone while kissing someone else?",
      "🔥 Would you ever consider a threesome?",
      "🔥 Have you ever sent a nude and regretted it?",
      "🔥 Who in this room do you think would be the best kisser?",
      "🔥 Have you ever had feelings for two people simultaneously?",
      "🔥 What's your biggest secret turn-on?",
      "🔥 Have you ever had a secret relationship?",
      "🔥 Do you prefer taking control or letting your partner take control?",
      "🔥 What's the boldest thing someone has done to seduce you?",
      "🔥 Have you ever had a crush on someone much older than you?",
      "🔥 What's something you've wanted to ask your partner to try but felt too embarrassed?",
      "🔥 Who in this room would you choose for a no-strings-attached date?",
      "🔥 Have you ever secretly checked someone out while standing next to your partner?",
      "🔥 What's the most inappropriate moment you've felt turned on?",
      "🔥 Have you ever regretted spending the night with someone?",
      "🔥 Have you ever had a holiday fling?",
      "🔥 What's the biggest lie you've told to impress someone you fancied?",
      "🔥 Have you ever kissed someone without knowing their name?",
      "🔥 Have you ever been attracted to your friend's sibling?",
      "🔥 What's your most embarrassing intimate experience?",
      "🔥 Have you ever secretly enjoyed someone flirting with you while you were committed?",
      "🔥 Would you rather have a passionate night with your celebrity crush or your first love?",
      "🔥 Have you ever been jealous of your partner's previous intimate experiences?",
      "🔥 What's the most scandalous rumour you've heard about yourself?",
      "🔥 Have you ever been tempted to cheat?",
      "🔥 What's your biggest weakness when someone is flirting with you?",
      "🔥 Have you ever had a crush on two siblings?",
      "🔥 Have you ever flirted with someone purely because you found them physically attractive?",
      "🔥 What's the most daring outfit you've worn to attract someone?",
      "🔥 Have you ever accidentally called someone by your ex's name?",
      "🔥 Would you ever date someone in this group secretly?",
      "🔥 What's one confession that would surprise your partner?",
    ],
  },
  dare: {
    funny: [
      "🎯 Oru minute kuranganne pole abhinayikkanam!",
      "🎯 Ninte peru paattaayi paadanam!",
      "🎯 Kannadachu oru chithram varaykkanam, mattullavar oohikkanam!",
      "🎯 Oru vaartha avathaarakanne pole innathe sambhavangal parayanam!",
      "🎯 30 second chirikkaathe ellavareyum nokkanam!",
      "🎯 Oru cinema dialogue kunjinte shabdhathil parayanam!",
      "🎯 Thalayil oru pusthakam vechu muriyil nadakkanam!",
      "🎯 Ninte priyappetta paattu vaaya moodi moolanam, team oohikkanam!",
      "🎯 Oru minute robot pole samsarikkanam!",
      "🎯 Ellavarkkum oro vilipperu idanam!",
      "🎯 Kaserayil irunnu dance cheyyanam!",
      "🎯 Oru parasyam abhinayichu kaanikkanam — sadhanam jayichavar parayum!",
      "🎯 Mundu madakki style walk cheythu kaanikkanam!",
      "🎯 Auto horn shabdam undaakki traffic-il stuck aaya pole abhinayikkanam!",
      "🎯 Chayakkada chettan aayi ellavarkkum order edukkanam!",
      "🎯 Oru minute news reader pole innathe kaaryangal parayanam!",
      "🎯 Ellavarudeyum peru paattaakki paadanam!",
      "🎯 Kannadachu oru aana varaykkanam, team guess cheyyanam!",
      "🎯 30 second statue pole nilkkanam, aarum chirippikkaan nokkum!",
      "🎯 Oru cinema dialogue kunjinte voice-il parayanam!",
      "🎯 Thalayil pusthakam vechu muriyil nadakkanam, veezharuthu!",
      "🎯 Robot pole dance cheyyanam 30 second!",
      "🎯 Ellavarkkum oro funny vilipperu idanam!",
      "🎯 Chayakkada chettan aayi order edukkanam full acting-ode!",
      "🎯 Auto horn sound undaakki traffic scene abhinayikkanam!",
      "🎯 30 seconds seductive aayi flirt cheythu impress cheyyuka.",
      "🎯 Oru aaline choose cheythu 30 seconds seductive eye contact cheyyuka.",
      "🎯 \"Njan ninne date cheythal...\" ennu thudangi oru naughty sentence complete cheyyuka.",
      "🎯 Oru aaline romantic aayi proposal cheyyuka.",
      "🎯 Ivide ullavaril ninn ninte dream date aareyennu choose cheyyuka.",
      "🎯 Oru aalodu \"Ninte aduthu irikkumbol enikku butterflies varunnu\" ennu parayuka.",
      "🎯 Ninte ex-ne kurichu oru naughty memory parayuka.",
      "🎯 Oru aaline choose cheythu avarude attractive quality whisper cheyyuka. (sammathathode mathram)",
      "🎯 1 minute full flirty dialogue paranju oraaline blush aakkanam.",
      "🎯 Winners-il oraale nokki slow wink cheythu smile kodukkuka.",
      "🎯 Oru aalkku oru flirty compliment kannil nokki parayuka.",
      "🎯 Partner-inu oru romantic nickname ittu vilikkuka. (sammathathode mathram)",
      "🎯 Oru love dialogue filmy style-il parayuka, expression-ode.",
      "🎯 Oru aale nokki 20 second kannil nokkanam, chirikkaathe. (sammathathode mathram)",
      "🎯 Romantic paattinte 2 lines oraale nokki paaduka.",
      "🎯 First date scene abhinayikkuka — nervous aayi, smile-ode.",
      "🎯 Oru aalodu knee-il irunnu funny proposal cheyyuka.",
      "🎯 Ellavarkkum flying kiss kodukkuka, filmy style-il.",
      "🎯 Oru aalude chiri-ye kurichu compliment parayuka.",
      "🎯 Partner-ude koode heart pose photo edukuka. (sammathathode mathram)",
      "🎯 Oru romantic message vaayikkunna pole expression-ode vaayikkuka.",
      "🎯 Oru aale choose cheythu avarude style-ine kurichu compliment parayuka.",
      "🎯 30 second full flirty dialogue parayuka, ellavarum kelkkanam.",
      "🎯 Oru aalodu \"Ninte chiri kandaa enikku butterflies\" ennu parayuka.",
      "🎯 Oru aalude peru romantic aayi vilichu oru compliment parayuka.",
      "🎯 Partner-inte kai pidichu oru love dialogue parayuka. (sammathathode mathram)",
      "🎯 Romantic hero entry pole slow-motion walk cheythu varuka.",
      "🎯 Oru aale choose cheythu avarude kannine kurichu compliment parayuka.",
      "🎯 Oru love letter ezhuthunna pole vaayichu kaanikkuka.",
      "🎯 Ellavarudeyum munnil oru aale blush aakkunna compliment parayuka.",
      "🎯 Oru aalodu whisper aayi oru compliment parayuka. (sammathathode mathram)",
      "🎯 Date-inu vilikkunna pole oru aale invite cheyyuka, filmy style-il.",
      "🎯 Oru aale nokki heart shape kai kondu kaanichu smile kodukkuka.",
      "🎯 1 minute romantic hero/heroine pole dialogue parayuka.",
    ],
    naughty: [
      "🌶️ Ivide ullavaril ninn kiss cheyyan thonnunna oraaline choose cheyyuka.",
      "🌶️ Oru aalude cheviyil oru naughty dialogue whisper cheyyuka. (sammathathode mathram)",
      "🌶️ Ninte ettavum naughty fantasy 2 lines-il describe cheyyuka.",
      "🌶️ Oru aaline choose cheythu avarude lips-ne kurichu compliment cheyyuka.",
      "🌶️ Oru romantic kiss scene act cheyyuka. (sammathathode mathram)",
      "🌶️ Ninte crush-inu ayakkan agrahicha bold message parayuka.",
      "🌶️ Oru aalude madiyil 1 minute irikkuka (consent undenkil).",
      "🌶️ Oru aaline nokki double meaning dialogue parayuka.",
      "🌶️ Ninte first kiss story full details-il parayuka.",
      "🌶️ Ninte ettavum bold aaya chat experience parayuka.",
      "🌶️ Oru romantic song seductive expressions-ode perform cheyyuka.",
      "🌶️ Slow dance pose-il ninnu oru romantic dialogue parayuka. (sammathathode mathram)",
      "🌶️ Crush-inu ayakkunna pole oru bold message urakke vaayikkuka.",
      "🌶️ Oru aale nokki double meaning dialogue parayuka, chirichu kond.",
      "🌶️ Oru aalkku shoulder massage 30 second kodukkuka. (sammathathode mathram)",
      "🌶️ Oru romantic scene abhinayikkuka, partner sammathathode mathram.",
      "🌶️ Give someone a 15-second kiss. (willing player only)",
      "🌶️ Perform a seductive lap dance for a willing player.",
      "🌶️ Blindfold yourself and let a consenting player kiss your cheek or neck.",
      "🌶️ Whisper something that would make another player blush. (willing player only)",
      "🌶️ Demonstrate your favourite way of being kissed.",
      "🌶️ Recreate a passionate movie kiss with a willing player.",
      "🌶️ Let someone feed you a strawberry without using your hands. (willing player only)",
      "🌶️ Slow dance with someone while holding them around the waist. (willing player only)",
      "🌶️ Sit face-to-face on someone's lap for 30 seconds. (willing player only)",
      "🌶️ Kiss someone in three different places: forehead, cheek and neck. (willing player only)",
      "🌶️ Demonstrate how you would seduce your crush without speaking.",
      "🌶️ Give someone a romantic massage for two minutes. (willing player only)",
      "🌶️ Hold your lips an inch away from someone's for 30 seconds without kissing. (willing player only)",
      "🌶️ Tell someone exactly what you find irresistible about them.",
      "🌶️ Let a willing player whisper something flirty into your ear without reacting.",
      "🌶️ Perform your best seductive walk across the room.",
      "🌶️ Recreate your most romantic first kiss. (willing player only)",
      "🌶️ Give someone a kiss while maintaining eye contact beforehand. (willing player only)",
      "🌶️ Let another player choose a romantic dare for you. (skip anytime, no explanation needed)",
      "🌶️ Spend one minute flirting with someone as though you're both on a secret date. (willing player only)",
      "🌶️ Deliver your best seductive dialogue in your mother tongue.",
      "🌶️ Act out how you behave the morning after a romantic night.",
      "🌶️ Give your best impression of someone trying to hide a love bite.",
      "🌶️ Read an ordinary food menu in your most seductive voice.",
      "🌶️ Demonstrate how you would flirt with a stranger in a lift.",
      "🌶️ Propose a secret romantic getaway to someone in the room. (willing player only)",
      "🌶️ Let the group choose your imaginary dating-app bio.",
      "🌶️ Act out being caught flirting by your partner.",
      "🌶️ Give someone a romantic compliment without using any words. (willing player only)",
      "🌶️ Perform a dramatic striptease using only your jacket or accessories.",
      "🌶️ Pretend you're trying to convince your crush to stay the night.",
      "🌶️ Recreate a steamy perfume advertisement with another willing player.",
      "🌶️ Sing a romantic song while kneeling in front of someone. (willing player only)",
      "🌶️ Describe your dream date using only double meanings.",
      "🌶️ Pretend you're waking up beside your celebrity crush.",
      "🌶️ Flirt with a pillow as though it's your secret lover.",
      "🌶️ Give a willing player a blindfolded chocolate-tasting experience.",
      "🌶️ Act out a romantic encounter that gets interrupted by a phone call.",
      "🌶️ Deliver a fictional voicemail to your secret lover.",
      "🌶️ Spend the next three rounds speaking in your most seductive voice.",
    ],
  },
};
function loserTeams(room) {
  const tc = room.scores.length;
  const low = Math.min(...room.scores.slice(0, tc));
  return room.scores.map((v, i) => v === low ? i : -1).filter(i => i >= 0);
}
const LOSER_MODES = ['wheel', 'truthdare'];
const LOSER_GENRES = ['funny', 'naughty'];
function loserPool(mode, genre, kind) {
  if (mode === 'wheel') return genre === 'naughty' ? NAUGHTY_WHEEL : PUNISHMENTS;
  return TRUTH_DARE[kind][genre];
}
// ---- Punishment no-repeat decks (NEBIN: naughty dares repeat vararuth) ----
// One shuffled deck per pool (wheel/truth/dare x funny/naughty), persisted
// ON THE ROOM (room.punishDecks) so repeats never happen across punishment
// sessions or games in the same room — restart/new game keeps the decks.
// Only when a pool is fully exhausted is it reshuffled, avoiding an
// immediate repeat of the last task and tasks already given this session.
function punishKey(mode, genre, kind) {
  return (mode === 'wheel' ? 'wheel' : kind) + ':' + genre;
}
function ensurePunishDecks(room) {
  if (!room.punishDecks || typeof room.punishDecks !== 'object' || Array.isArray(room.punishDecks))
    room.punishDecks = {};
  for (const mode of LOSER_MODES) for (const genre of LOSER_GENRES) {
    const kinds = mode === 'wheel' ? ['wheel'] : ['truth', 'dare'];
    for (const kind of kinds) {
      const key = punishKey(mode, genre, kind);
      const pool = loserPool(mode, genre, kind);
      let st = room.punishDecks[key];
      if (!st || typeof st !== 'object') st = room.punishDecks[key] = {};
      const clean = arr => {
        const seen = new Set(), out = [];
        for (const t of (Array.isArray(arr) ? arr : []))
          if (pool.includes(t) && !seen.has(t)) { seen.add(t); out.push(t); }
        return out;
      };
      st.used = clean(st.used);
      st.deck = clean(st.deck).filter(t => !st.used.includes(t));
      if (!pool.includes(st.last)) st.last = st.used.length ? st.used[st.used.length - 1] : null;
    }
  }
  // Seed from a punishment session already running (legacy rooms saved
  // before decks existed): tasks already given stay used.
  const p = room.punishment;
  if (p && Array.isArray(p.results) && p.mode && p.genre) {
    for (const r of p.results) {
      if (!r || !r.task || !r.kind) continue;
      const st = room.punishDecks[punishKey(p.mode, p.genre, r.kind)];
      if (!st) continue;
      st.used = st.used.filter(t => t !== r.task); st.used.push(r.task);
      st.deck = st.deck.filter(t => t !== r.task);
      st.last = r.task;
    }
  }
  return room.punishDecks;
}
function drawPunishmentTask(room, mode, genre, kind, avoid) {
  ensurePunishDecks(room);
  const pool = [...new Set(loserPool(mode, genre, kind))];
  const st = room.punishDecks[punishKey(mode, genre, kind)];
  const avoidSet = new Set([...(avoid || [])].filter(t => pool.includes(t)));
  st.deck = st.deck.filter(t => !st.used.includes(t) && !avoidSet.has(t));
  if (!st.deck.length) {
    const remaining = pool.filter(t => !st.used.includes(t) && !avoidSet.has(t));
    if (remaining.length) {
      st.deck = impShuffle(remaining);
    } else {
      // Pool exhausted: reshuffle everything except this session's tasks,
      // and never draw the immediately previous task first again.
      const cand = pool.filter(t => !avoidSet.has(t));
      const deckPool = cand.length ? cand : pool;
      st.used = [...avoidSet];
      st.deck = impShuffle(deckPool);
      if (st.deck.length > 1 && st.deck[st.deck.length - 1] === st.last) {
        const tmp = st.deck[0]; st.deck[0] = st.deck[st.deck.length - 1];
        st.deck[st.deck.length - 1] = tmp;
      }
    }
  }
  const task = st.deck.pop();
  st.used = st.used.filter(t => t !== task); st.used.push(task);
  st.last = task;
  return task;
}
function loserPlayers(room) {
  if ((room.gameType === 'imposter' && room.phase === 'imp-finished') || room.phase === 'mini-finished' || room.phase === 'wh-finished' || room.phase === 'peru-finished' || room.phase === 'wink-finished' || room.phase === 'higher-finished' || room.phase === 'prove-finished') {
    const im = room.phase === 'mini-finished' ? (room.mini || {}) : room.phase === 'wh-finished' ? (room.whispers || {}) : room.phase === 'peru-finished' ? (room.peru || {}) : room.phase === 'wink-finished' ? (room.wink || {}) : room.phase === 'higher-finished' ? (room.higher || {}) : room.phase === 'prove-finished' ? (room.prove || {}) : (room.imposter || {});
    const scores = im.scores || {};
    const low = Math.min(...room.players.map(p => scores[p.id] || 0));
    // Lowest score gets punishment; if everyone tied, everyone queues.
    return room.players.filter(p => (scores[p.id] || 0) === low);
  }
  if (room.phase === 'duel-finished') {
    const ids=(room.duel||{}).punishmentIds||[];
    const q=room.players.filter(p=>ids.includes(p.id));
    if(q.length) return q;
  }
  if (room.phase === 'tourney-finished') {
    const ids=(room.tourney||{}).punishmentIds||[];
    const q=room.players.filter(p=>ids.includes(p.id));
    if(q.length) return q;
  }
  if (room.phase === 'para-finished') {
    const pa = room.para || {};
    const ts = pa.teamScores || [0, 0];
    const lowTeam = ts[0] === ts[1] ? [0, 1] : [ts[0] < ts[1] ? 0 : 1];
    return room.players.filter(pl => {
      const t = (pa.teamOf || []).find(x => x.playerId === pl.id);
      return lowTeam.includes(t ? t.team : pl.team);
    });
  }
  const teams = loserTeams(room);
  return room.players.filter(p => teams.includes(p.team));
}
function punishmentQueue(room) {
  return loserPlayers(room).map(p => ({ playerId: p.id, name: p.name, avatar: p.avatar || null, team: p.team }));
}
// Fresh per-player punishment state: one task for EACH losing player, in queue order.
function freshPunishment(room, mode = null, genre = null) {
  return {
    // Step flow: 1 = choose Punishment Wheel / Truth or Dare,
    // 2 = choose genre, 3 = punishment starts.
    step: mode && genre ? 3 : mode ? 2 : 1,
    mode, genre, kind: null, task: null, naughtyWarn: genre === 'naughty',
    teams: room.gameType === 'keri' ? loserTeams(room) : [],
    queue: punishmentQueue(room), currentIndex: 0, results: [],
    playerId: null, name: null, avatar: null, team: null,
    spins: 0, totalSpins: 0, double: false, done: false,
  };
}
// Migrate old single-task punishment state (saved rooms) to the per-player shape.
function ensurePunishment(room) {
  const p = room.punishment;
  if (!p) return null;
  if (Array.isArray(p.queue) && Array.isArray(p.results)) {
    // Legacy room already on Naughty before the warning existed: gate it
    // before the first draw. Already-started sessions are not re-gated.
    if (p.genre === 'naughty' && !(p.totalSpins >= 1) && p.naughtyWarn === undefined)
      p.naughtyWarn = true;
    if (p.genre !== 'naughty') p.naughtyWarn = false;
    if (!p.step) { // saved before step flow existed
      if (p.totalSpins >= 1) p.step = 3;
      else { p.mode = null; p.genre = null; p.step = 1; }
    }
    return p;
  }
  const fresh = freshPunishment(room, p.mode || 'wheel', p.genre || 'funny');
  if (p.task && fresh.queue.length) {
    const first = fresh.queue[0];
    fresh.results = [{ ...first, kind: p.kind || 'wheel', task: p.task, spins: p.spins || 1, double: !!p.double }];
    fresh.kind = p.kind || 'wheel'; fresh.task = p.task;
    fresh.playerId = first.playerId; fresh.name = first.name; fresh.avatar = first.avatar; fresh.team = first.team;
    fresh.spins = p.spins || 1; fresh.totalSpins = p.spins || 1; fresh.double = !!p.double;
  }
  if (!p.task) { fresh.mode = null; fresh.genre = null; fresh.step = 1; fresh.naughtyWarn = false; }
  room.punishment = fresh;
  return fresh;
}
function mirrorCurrent(p) {
  const cur = p.results[p.currentIndex] || null;
  const who = p.queue[p.currentIndex] || null;
  p.kind = cur ? cur.kind : null;
  p.task = cur ? cur.task : null;
  p.spins = cur ? cur.spins : 0;
  p.double = cur ? !!cur.double : false;
  p.playerId = who ? who.playerId : null;
  p.name = who ? who.name : null;
  p.avatar = who ? who.avatar : null;
  p.team = who ? who.team : null;
  p.done = p.currentIndex >= p.queue.length;
  return p;
}
// Host step flow: step 1 picks mode, step 2 picks genre, then step 3 starts.
// Invalid values are ignored; genre before mode is ignored.
function selectPunishment(room, body) {
  const prev = ensurePunishment(room);
  if (prev && prev.totalSpins >= 1) return; // locked once drawn
  if (body.mode !== undefined && !LOSER_MODES.includes(body.mode)) return;
  if (body.genre !== undefined && !LOSER_GENRES.includes(body.genre)) return;
  if (!prev && body.mode === undefined) return; // genre first: nothing to attach to
  const p = prev || freshPunishment(room);
  room.punishment = p;
  if (body.mode !== undefined) {
    p.mode = body.mode;
    if (body.genre === undefined) { p.genre = null; p.step = 2; p.naughtyWarn = false; }
  }
  if (body.genre !== undefined) {
    if (!p.mode) return;
    p.genre = body.genre;
    p.step = 3;
    // Naughty never starts straight away: big consent warning first,
    // host confirms (punishmentConsent) or backs out to Funny.
    p.naughtyWarn = body.genre === 'naughty';
  }
}
// Back one step (before the first draw): genre -> mode, mode -> start over.
function backPunishment(room) {
  const p = ensurePunishment(room);
  if (!p || p.totalSpins >= 1) return;
  if (p.naughtyWarn) { p.step = 2; p.genre = null; p.naughtyWarn = false; }
  else if (p.step === 3) { p.step = 2; p.genre = null; p.naughtyWarn = false; }
  else if (p.step === 2) { p.step = 1; p.mode = null; p.genre = null; p.naughtyWarn = false; }
}
// Host confirms everyone is adult + consenting after the Naughty warning.
function consentPunishment(room) {
  const p = ensurePunishment(room);
  if (!p || p.genre !== 'naughty' || !p.naughtyWarn) return;
  p.naughtyWarn = false;
}
function spinPunishment(room, body = {}) {
  const p = ensurePunishment(room);
  // Punishment only starts at step 3 (mode + genre chosen).
  if (!p || p.step !== 3 || !p.mode || !p.genre || p.naughtyWarn) return;
  if (p.done || p.currentIndex >= p.queue.length) return; // everyone punished
  const who = p.queue[p.currentIndex];
  const existing = p.results[p.currentIndex] || null;
  if (existing && existing.spins >= 2) return; // one re-draw per player only
  let kind;
  if (p.mode === 'wheel') kind = 'wheel';
  else {
    kind = existing ? existing.kind : body.kind; // each player picks Truth or Dare
    if (!['truth', 'dare'].includes(kind)) return;
  }
  // No repeats across sessions/games in this room: shuffled deck per pool
  // persisted on the room; this session's tasks are also avoided.
  const task = drawPunishmentTask(room, p.mode, p.genre, kind,
    new Set(p.results.map(r => r.task)));
  const result = {
    ...who, kind, task,
    spins: existing ? existing.spins + 1 : 1,
    double: !!existing,
  };
  p.results[p.currentIndex] = result;
  p.totalSpins += 1;
  mirrorCurrent(p);
}
// Move to the next losing player (only after the current one has a task).
function nextPunishment(room) {
  const p = ensurePunishment(room);
  if (!p || p.done) return;
  if (!p.results[p.currentIndex]) return; // current player not drawn yet
  p.currentIndex += 1;
  mirrorCurrent(p);
}
const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const code4 = () => { const c = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 4; i++) s += c[Math.floor(Math.random() * c.length)]; return s; };
// Cloudflare request geo (country/city/region) for owner dashboard only.
// Never in publicState: players/hosts do not see each other's location.
const cleanGeo = g => { if (!g || typeof g !== 'object') return null;
  const s = v => String(v || '').trim().slice(0, 60);
  const geo = { country: s(g.country), city: s(g.city), region: s(g.region) };
  return (geo.country || geo.city) ? geo : null; };
const geoLabel = g => g ? [g.city, g.region, g.country].filter(Boolean).join(', ') : '';

/* New character set uploaded by NEBIN: whitelist id->name pairs
   (same ids as CHARACTERS in public/index.html). Old set deleted. */
const CHARACTER_NAMES = {
  'thengakkaran':'Mr Ponjikkara','gafoor-ka-dosth':'Gafoor ka Dosth',
  'thrivikraman-pideli':'Member','ramanan':'Ramanan','braanthu':'Anjooraan',
  'violet-annan':'','moythootty':'Sulaimaan','pipe-saab':'',
  'kittunni':'','rdp-annan':'Sakhaav','chain-annan':'Maayinkutty',
  'mundu-annan':'Kunjikoonan','kuda-annan':'Sir C P',
  'manja-annan':'Appukuttan', 'orange-annan':'Shammi', 'police-annan':'Raayamaanikyam', 'chuvappu-annan':'Aadu thoma',
  'pink-annan':'Kunjiraman', 'chair-annan':'Sakhaav', 'neela-annan':'Thalathil Dineshan', 'meesha-annan':'Daasan',
  'pacha-annan':'Dashamoolam Damu', 'thoppi-annan':'Arakkal Abu', 'aadu-annan':'Shaji Pappan', 'penkutty':'Naagavalli',
  'kannada-saab':'Poland',
  'raktha-kannu':'Neeli', 'iruttu-yakshi':'Ganga', 'vampire-chechi':'Rosy', 'karthumbi':'Kaarthumbi', 'chembarathi-annan':'Dasappettan', 'chuvanna-chechi':'', 'violet-chechi':'Maya Mohini', 'churuli-chechi':'Gunda Binu', 'alari-annan':'Kaalakeyan', 'yodha-annan':'Bahubali', 'vella-saree-ammachi':'Aanapaara Ammachi', 'rani-chechi':'Sivagaami Devi', 'manja-kannada-chechi':'UDC Kumari',
  'delulu':'Delulu', 'clara':'Thangamma', 'tessa':'Clara', 'vella-shirt-chechi':'Tessa', 'dude':'Dude', 'saathaan-xavier':'Saathaan Xavier', 'sarbath-shameer':'Sarbath Shameer', 'baasanthi':'Baasanthi', 'aayisha':'Aayisha', 'moidooty-haaji':'Moidooty Haaji', 'kulapulli-leela':'Kulapulli Leela', 'pathivratha':'Pathivratha', 'indumathi':'Indumathi',
};
const CHARACTER_IDS = new Set(Object.keys(CHARACTER_NAMES));
const MAX_SELFIE_CHARS = 45000; // ~33KB binary; client downscales to <30KB
function sanitizeAvatar(a) {
  if (!a || typeof a !== 'object') return null;
  if (a.type === 'character' && CHARACTER_IDS.has(a.id)) return { type: 'character', id: a.id };
  if ((a.type === 'selfie' || a.type === 'upload') && typeof a.dataUrl === 'string'
      && a.dataUrl.length <= MAX_SELFIE_CHARS
      && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(a.dataUrl)) {
    return { type: 'selfie', dataUrl: a.dataUrl };
  }
  return null; // invalid/oversized -> default initial avatar, join still works
}

// Join name: player enters their own name (required for new joins,
// enforced in the join handler; reconnects keep their entered name).
// Preset character names are never used or shown. Deduped in-room
// with a number suffix (Nebin, Nebin 2, ...).
function joinPlayerName(room, body, avatar) {
  const explicit = String((body && body.name) || '').trim().slice(0, 20);
  const base = explicit || 'Kalikaran'; // fallback only for reconnect snapshots
  const taken = new Set(room.players.map(p => String(p.name || '').toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const suffix = ' ' + n;
    const candidate = base.slice(0, 20 - suffix.length).trimEnd() + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

// ---- Accidental Kadakk Purathu rejoin (NEBIN condition) ----
// Mid-game rejoin ONLY via the unique room code + same peru + same
// character/avatar as the exited player. Code lookup activates only
// the exited character(s) on the join screen; wrong peru/character
// is blocked, brand-new late join is blocked. Snapshot keeps the
// player id/team/stats; scores/roles keyed by id stay in the room,
// extras restore lives/votes/bets/answers.
const normPlayerName = n => String(n || '').trim().replace(/\s+/g, ' ').toLowerCase();
const avatarKey = a => !a ? 'none'
  : a.type === 'character' ? 'character:' + a.id : 'selfie:' + (a.dataUrl || '');
function snapshotRemovedPlayer(room, player, opts = {}) {
  if (!room.reconnect || typeof room.reconnect !== 'object') room.reconnect = {};
  const id = player.id, ex = {};
  const lives = (g, key) => { const s = room[g];
    if (s && (s.lives?.[id] != null || s.outIds?.includes(id)))
      ex[key] = { lives: s.lives?.[id], out: !!s.outIds?.includes(id) }; };
  lives('higher', 'higher');
  if (room.wink?.deadIds?.includes(id)) ex.winkDead = true;
  if (room.imposter && (room.imposter.votes?.[id] || room.imposter.powers?.[id]
      || room.imposter.clueBase?.includes(id)))
    ex.imp = { vote: room.imposter.votes?.[id] || null,
      powers: room.imposter.powers?.[id] || null,
      clue: !!room.imposter.clueBase?.includes(id), drawing: room.imposter.drawings?.[id] || null };
  if (room.mini?.votes?.[id] != null)
    ex.mini = { vote: room.mini.votes[id], at: room.mini.voteTimes?.[id] || null };
  if (room.peru && (room.peru.answers?.[id] || room.peru.submitted?.[id]))
    ex.peru = { answers: room.peru.answers?.[id] || null,
      submitted: !!room.peru.submitted?.[id] };
  if (room.duel?.bets?.[id]) ex.duelBet = room.duel.bets[id];
  room.reconnect[id] = { player: JSON.parse(JSON.stringify(player)),
    removedAt: Date.now(), kicked: !!opts.kicked,
    extras: JSON.parse(JSON.stringify(ex)) };
}
function liveSnapshots(room) {
  return Object.entries(room.reconnect || {})
    .filter(([, snap]) => snap && snap.player && !snap.kicked
      && Date.now() - snap.removedAt <= PRESENCE.reconnectMs)
    .map(([pid, snap]) => ({ pid, snap }));
}
function findSnapshotMatch(room, name, avatar) {
  const key = normPlayerName(name);
  const avKey = avatarKey(sanitizeAvatar(avatar));
  if (!key) return null;
  let best = null;
  for (const entry of liveSnapshots(room)) {
    if (normPlayerName(entry.snap.player.name) !== key) continue;
    if (avatarKey(entry.snap.player.avatar) !== avKey) continue;
    if (!best || entry.snap.removedAt > best.snap.removedAt) best = entry;
  }
  return best;
}
// Join-screen code lookup: exited character(s) mathram activate cheyyan.
function rejoinLookup(room) {
  const started = room.phase !== 'lobby';
  return { code: room.code, phase: room.phase, started,
    // Peru/team reveal cheyyilla: code ulla aarkkum exited aal aayi
    // kayaran pattilla. Character id mathram, grey-out-inu vendi.
    exited: started ? liveSnapshots(room).map(({ snap }) => ({
      avatar: snap.player.avatar?.type === 'character'
        ? { type: 'character', id: snap.player.avatar.id } : null })) : [] };
}
function restoreSnapshotPlayer(room, pid, snap) {
  const player = snap.player; // peru/avatar/team exactly as exited
  player.name = joinPlayerName(room, { name: player.name }, player.avatar);
  player.lastSeen = Date.now(); room.lastActivity = Date.now();
  room.players.push(player);
  delete room.reconnect[pid];
  const id = player.id, ex = snap.extras || {};
  const lives = (g, norm, saved) => { if (!saved) return; const s = norm(room);
    if (saved.lives != null) s.lives[id] = saved.lives;
    s.outIds = saved.out ? [...new Set([...s.outIds, id])]
      : s.outIds.filter(x => x !== id); };
  lives('higher', normalizeHigher, ex.higher);
  if (ex.winkDead) { const w = normalizeWink(room);
    if (!w.deadIds.includes(id)) w.deadIds.push(id); }
  if (ex.imp) { const im = normalizeImposter(room);
    if (ex.imp.vote) im.votes[id] = ex.imp.vote;
    if (ex.imp.powers) im.powers[id] = ex.imp.powers;
    if (ex.imp.clue && !im.clueBase.includes(id)) im.clueBase.push(id);
    if (ex.imp.drawing) im.drawings[id] = ex.imp.drawing; }
  if (ex.mini) { const m = normalizeMini(room);
    m.votes[id] = ex.mini.vote; if (ex.mini.at) m.voteTimes[id] = ex.mini.at; }
  if (ex.peru) { const p = normalizePeru(room);
    if (ex.peru.answers) p.answers[id] = ex.peru.answers;
    if (ex.peru.submitted) p.submitted[id] = true; }
  if (ex.duelBet) normalizeDuel(room).bets[id] = ex.duelBet;
  return player;
}

const todayKey = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
// Presence: clients poll/heartbeat every 1s. A player is "connected"
// if seen in the last 3.5s (internal only; UI always shows active). Screen off /
// disconnected NEVER exits a player: once joined they stay in their
// team/session till the game ends. Only Kadakk Purathu (or host kick)
// removes a player. Re-entering the same room code reconnects them to
// the same player and team. Rooms are cleaned up only when finished
// and idle for over 2 hours.
const THINK_SEC = 20; // Abhinaya: max 20s think, then actor taps Start (no auto-start)
const ACTOR_WAIT_MS = 90000; // max wait for picked actor to open phone
const PRESENCE = { connectedMs: 3500, actorMs: 25000,
  reconnectMs: 24 * 3600 * 1000, roomMs: 2 * 3600 * 1000 };
// Host-marked awards (anytime: lobby / game / winner).
const AWARD_PRESETS = ['Best Actor', 'Comedy King/Queen', 'Mass Entry', 'Super Guess', 'Sticker Star'];
function markAward(room, body) {
  if (!Array.isArray(room.markedAwards)) room.markedAwards = [];
  if (room.awardSeq == null) room.awardSeq = 0;
  const player = room.players.find(x => x.id === (body && body.playerId));
  if (!player || !AWARD_PRESETS.includes(body.award)) return null;
  const points = [0, 5, 10].includes(body.points) ? body.points : 0;
  const entry = { id: ++room.awardSeq, playerId: player.id, name: player.name,
    avatar: player.avatar || null, team: player.team, award: body.award,
    points, at: Date.now() };
  room.markedAwards.push(entry);
  if (room.markedAwards.length > 50) room.markedAwards = room.markedAwards.slice(-50);
  if (points && room.scores[player.team] != null) room.scores[player.team] += points;
  if (room.phase === 'finished' && points) {
    // Bonus on the winner screen can change the result: recompute winner.
    const top = Math.max(...room.scores);
    const leaders = room.scores.map((v, i) => v === top ? i : -1).filter(i => i >= 0);
    room.winner = leaders.length === 1 ? leaders[0] : -1;
  }
  room.commentary = `🏆 ${player.name} — ${body.award}!`;
  room.lastActivity = Date.now();
  return entry;
}

// Host manual score correction: point mark cheyyan miss cheythaal
// host add/subtract cheyyam. Applies immediately on every screen.
function scoreAdjust(room, body) {
  const tc = [2, 3, 4].includes(room.teamCount) ? room.teamCount : 2;
  const team = body && body.team, delta = body && body.delta;
  if (!Number.isInteger(team) || team < 0 || team >= tc) return null;
  if (!Number.isInteger(delta) || delta === 0 || delta < -20 || delta > 20) return null;
  if (!Array.isArray(room.scores)) room.scores = Array(tc).fill(0);
  const before = room.scores[team] || 0;
  room.scores[team] = Math.max(0, before + delta);
  const applied = room.scores[team] - before;
  if (room.phase === 'lobby') {
    // Lobby correction survives the score reset at game start.
    if (!Array.isArray(room.lobbyScoreAdjust)) room.lobbyScoreAdjust = Array(tc).fill(0);
    room.lobbyScoreAdjust[team] = (room.lobbyScoreAdjust[team] || 0) + applied;
  }
  if (room.phase === 'finished') {
    const top = Math.max(...room.scores);
    const leaders = room.scores.map((v, i) => v === top ? i : -1).filter(i => i >= 0);
    room.winner = leaders.length === 1 ? leaders[0] : -1;
  }
  room.commentary = `✏️ Point mark cheythu: ${applied > 0 ? '+' : ''}${applied} point`;
  room.lastActivity = Date.now();
  return applied;
}



// ---- Kallan Kappalil Thanne (second inbuilt game, same room/players) ----
const IMP_CLUE_SEC = 30;
const IMP_DRAW_SEC = 45; // drawing variant: ellavarum ore samayam varaykkum // 30 sec per person per clue round, auto-advance
const IMP_CATEGORIES = ['food','cinema','kerala','veedu','yathra','dialogue','paattu','sthalam','funny','mixed'];
const IMP_CATEGORY_LABELS = {food:'Food',cinema:'Cinema',kerala:'Kerala',veedu:'Veedu',yathra:'Yathra',dialogue:'Dialogue',paattu:'Paattu',sthalam:'Sthalam',funny:'Funny 😂',mixed:'Mixed'};
// Funny reveal comments (rotate by round, outcome-based).
const IMP_FUNNY = {
  caught:['Pidichu! Kallan kappalil thanne undaayirunnu 😂','Ayyo kallan, clue-il thanne pidichu! 🕵️','Kallan scene contra aayi! 😄','Oru vote mathi, kallan out! 🎉'],
  escaped:['Kallan rakshapettu, ellarum urangi poyo? 😂','Aarum kandilla, kallan mass! 😈','Kappalil kallan, aarkkum ariyilla! 🤣','Ellarum thetti vote cheythu, comedy! 😂'],
  guessed:['Word-um kandu pidichu, kallan genius! 🎯','Pidichalum point eduthu, adipoli! 🔥','Kallan last laugh adichu! 😂'],
  guessWrong:['Guess thetti, kallan full comedy! 😂','Word ariyilla, ennalum acting mass! 🤣','Last chance-um poyi, ayyo! 😄'],
};
function impFunnyComment(im, outcome){
  const pool=IMP_FUNNY[outcome]||IMP_FUNNY.caught;
  return pool[(((im.round||1)-1)%pool.length+pool.length)%pool.length];
}
function impShuffle(a){ const x=[...a]; for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]];} return x; }

// ---- Equal chance (NEBIN: ella game-ilum ellarkkum equal chance) ----
// Fair rotation queue: {queue, acted, counts}. STRICT equal division
// (NEBIN: correct aayi equally divide cheythu kodukkanam): the player
// with the FEWEST turns is always picked next, regardless of phone
// connection state — disconnected/screen-off players are NEVER skipped
// (that made one active phone, Rosy, repeat majority of turns). Counts
// differ by at most 1. Exited players pruned; (re)joiners append at
// the current minimum count so they catch up without overtaking.
function fairQueueReset(ids){
  const counts={}; ids.forEach(id=>counts[id]=0);
  return { queue: impShuffle([...ids]), acted: [], counts };
}
function fairQueueSync(state, ids){
  if(!state || typeof state!=='object') state={};
  if(!Array.isArray(state.queue)) state.queue=[];
  if(!Array.isArray(state.acted)) state.acted=[];
  const idSet=new Set(ids);
  const clean=a=>[...new Set(a.filter(id=>idSet.has(id)))];
  state.queue=clean(state.queue);
  state.acted=clean(state.acted); // may overlap queue when counts govern
  const known=new Set([...state.queue,...state.acted]);
  const missing=ids.filter(id=>!known.has(id));
  if(missing.length) state.queue.push(...impShuffle(missing));
  if(!state.counts || typeof state.counts!=='object'){
    // Legacy queue: acted = picked once this cycle, queue = not yet.
    state.counts={};
    ids.forEach(id=>state.counts[id]=state.acted.includes(id)?1:0);
  }
  const present=ids.filter(id=>Number.isFinite(state.counts[id]));
  const minCount=present.length?Math.min(...present.map(id=>state.counts[id])):0;
  ids.forEach(id=>{ if(!Number.isFinite(state.counts[id])) state.counts[id]=minCount; });
  return state;
}
function fairQueueRemove(state, playerId){
  if(!state || typeof state!=='object') return state;
  if(Array.isArray(state.queue)) state.queue=state.queue.filter(id=>id!==playerId);
  if(Array.isArray(state.acted)) state.acted=state.acted.filter(id=>id!==playerId);
  return state;
}
function fairPick(state, ids, count=1){
  // NOTE: no eligibility/connection filter — strict equal division.
  state=fairQueueSync(state, ids);
  const picked=[];
  const order=[...state.queue, ...state.acted.filter(id=>!state.queue.includes(id))];
  while(picked.length<count && ids.length){
    const candidates=ids.filter(id=>!picked.includes(id));
    if(!candidates.length) break;
    const min=Math.min(...candidates.map(id=>state.counts[id]||0));
    const id=candidates.filter(x=>(state.counts[x]||0)===min)
      .sort((a,b)=>order.indexOf(a)-order.indexOf(b))[0];
    state.counts[id]=(state.counts[id]||0)+1;
    state.queue=state.queue.filter(x=>x!==id);
    if(!state.acted.includes(id)) state.acted.push(id);
    if(!state.queue.length && ids.length>1){
      // Cycle complete: everyone back in queue, counts keep governing.
      state.queue=impShuffle(ids.filter(x=>x!==id));
      state.acted=[id];
    }
    picked.push(id);
  }
  return { state, picked };
}
// Abhinaya: turns per team at least the largest team size, so every
// player acts at least once even if moviesPerTeam is smaller.
function abhinayaTotalTurns(room){
  const tc=[2,3,4].includes(room.teamCount)?room.teamCount:2;
  const movies=[5,10,15,20].includes(room.moviesPerTeam)?room.moviesPerTeam:5;
  let largest=0;
  for(let t=0;t<tc;t++)
    largest=Math.max(largest, room.players.filter(p=>p.team===t).length);
  return tc*Math.max(movies, largest);
}
function resetActorQueues(room){
  const tc=[2,3,4].includes(room.teamCount)?room.teamCount:2;
  room.actorQueues=Array.from({length:tc},(_,t)=>
    fairQueueReset(room.players.filter(p=>p.team===t).map(p=>p.id)));
  room.actorQueuesSeeded=2;
  delete room.equalTurnsPerTeam;
  return room.actorQueues;
}

// Mid-game seeding (NEBIN: ippo kalichondirikkunna gamilum equal
// chance): a room created before fair queues existed has no
// actorQueues (or empty-acted queues from the first equal-chance
// deploy). Seed once from history actor counts (+ current actor):
// queue = teammates with the fewest turns, acted = the rest, so
// nobody repeats before a teammate who has not acted yet.
function seedActorQueuesMidGame(room){
  if(room.actorQueuesSeeded===2) return; // v2: strict-count reseed (Rosy rebalance)
  if(room.gameType && room.gameType!=='keri') return;
  if(!['ready','ready-start','acting','steal','reveal'].includes(room.phase)) return;
  const history=Array.isArray(room.history)?room.history:[];
  if(!history.length && !room.turnIndex) return;
  const tc=[2,3,4].includes(room.teamCount)?room.teamCount:2;
  const counts={}; room.players.forEach(p=>counts[p.id]=0);
  const dupPtr={};
  for(const h of history){
    if(!h || h.actor==null) continue;
    const matches=room.players.filter(p=>p.team===h.team && p.name===h.actor);
    if(!matches.length) continue;
    const key=h.team+'|'+h.actor;
    const idx=dupPtr[key]||0; dupPtr[key]=idx+1;
    counts[matches[idx%matches.length].id]++;
  }
  // Current turn actor has not reached history yet.
  if(['ready','ready-start','acting','steal'].includes(room.phase)
     && room.actorId && counts[room.actorId]!=null) counts[room.actorId]++;
  let equalPerTeam=0;
  room.actorQueues=Array.from({length:tc},(_,t)=>{
    const members=room.players.filter(p=>p.team===t);
    if(!members.length) return {queue:[],acted:[],counts:{}};
    const min=Math.min(...members.map(p=>counts[p.id]||0));
    const max=Math.max(...members.map(p=>counts[p.id]||0));
    // Minimal team turns so final counts differ by at most 1:
    // everyone reaches max-1, those already at max stay there.
    const atMax=members.filter(p=>(counts[p.id]||0)===max).length;
    equalPerTeam=Math.max(equalPerTeam,
      max===0?0:(max-1)*members.length+atMax);
    const byCount=[...members].sort((a,b)=>(counts[a.id]||0)-(counts[b.id]||0));
    // Shuffle only within equal-count groups; fewest turns first,
    // majority player (Rosy) last until teammates catch up.
    const queue=[];
    for(let i=0;i<byCount.length;){
      let j=i; while(j<byCount.length && (counts[byCount[j].id]||0)===(counts[byCount[i].id]||0)) j++;
      queue.push(...impShuffle(byCount.slice(i,j).map(p=>p.id))); i=j;
    }
    const teamCounts={}; members.forEach(p=>teamCounts[p.id]=counts[p.id]||0);
    return { queue, acted: members.filter(p=>(counts[p.id]||0)>min).map(p=>p.id),
             counts: teamCounts };
  });
  if(equalPerTeam) room.equalTurnsPerTeam=Math.max(room.equalTurnsPerTeam||0, equalPerTeam);
  room.actorQueuesSeeded=2;
}
// Same seeding for Kallan imposter queue from imposter history.
function seedImposterQueueMidGame(room, im){
  if(im.imposterQueueSeeded) return;
  if(!String(room.phase||'').startsWith('imp-')) return;
  const history=Array.isArray(im.history)?im.history:[];
  if(!history.length && !(im.imposterIds||[]).length) return;
  const counts={}; room.players.forEach(p=>counts[p.id]=0);
  for(const h of history) for(const id of (h.imposterIds||[]))
    if(counts[id]!=null) counts[id]++;
  if(['imp-clue','imp-discuss','imp-vote'].includes(room.phase))
    for(const id of (im.imposterIds||[])) if(counts[id]!=null) counts[id]++;
  if(!room.players.length) return;
  const min=Math.min(...room.players.map(p=>counts[p.id]||0));
  im.imposterQueue={
    queue: impShuffle(room.players.filter(p=>(counts[p.id]||0)===min).map(p=>p.id)),
    acted: room.players.filter(p=>(counts[p.id]||0)>min).map(p=>p.id),
  };
  im.imposterQueueSeeded=true;
}

// ---- Movie repeat vararuth (NEBIN) ----
// Used film titles persist ON THE ROOM (room.usedFilms, oldest first),
// so deploys/evictions/restarts in the same room never repeat a film.
// Seeded from history + current film for a game already running.
// Applies across languages: same title never repeats.
function filmKey(t){ return String(t||'').trim().toLowerCase(); }
function markFilmUsed(room, title){
  if(!title) return;
  if(!Array.isArray(room.usedFilms)) room.usedFilms=[];
  const k=filmKey(title);
  room.usedFilms=room.usedFilms.filter(t=>filmKey(t)!==k);
  room.usedFilms.push(title); // most recent last (LRU order)
}
function seedUsedFilms(room){
  if(!Array.isArray(room.usedFilms)) room.usedFilms=[];
  const seen=new Set();
  room.usedFilms=room.usedFilms.filter(t=>{
    const k=filmKey(t); if(!k||seen.has(k)) return false; seen.add(k); return true;
  });
  for(const h of (Array.isArray(room.history)?room.history:[]))
    if(h && h.title && !seen.has(filmKey(h.title))){
      seen.add(filmKey(h.title)); room.usedFilms.push(h.title);
    }
  if(room.film && room.film.title) markFilmUsed(room, room.film.title);
  return room.usedFilms;
}
function pickFilm(room, pool, isUsedToday, poolKey){
  seedUsedFilms(room);
  const used=new Set(room.usedFilms.map(filmKey));
  const byKey=new Map(pool.map(f=>[filmKey(f.title), f]));
  // Shuffled deck on the room (NEBIN: live game-il varan ulla movie
  // shuffle cheyy): upcoming movies are shuffled once, then drawn
  // from the deck. Legacy live game: deck builds on first draw after
  // deploy from pool minus history/current/used. Language change
  // rebuilds the deck (used titles stay excluded across languages).
  if(!Array.isArray(room.filmDeck) || room.filmDeckLang!==poolKey){
    room.filmDeck=[]; room.filmDeckLang=poolKey; room.filmDeckReuse=false;
  }
  const inDeck=new Set();
  room.filmDeck=room.filmDeck.filter(t=>{
    const k=filmKey(t);
    if(!byKey.has(k) || (used.has(k) && !room.filmDeckReuse) || inDeck.has(k)) return false;
    inDeck.add(k); return true;
  });
  if(!room.filmDeck.length){
    let refill=pool.filter(f=>!used.has(filmKey(f.title))
      && !(isUsedToday && isUsedToday(f.title)));
    // Room list is authoritative: prefer a film unused in THIS room
    // over repeating one here, even if used today in another room.
    if(!refill.length) refill=pool.filter(f=>!used.has(filmKey(f.title)));
    if(!refill.length){
      // Whole pool exhausted: reuse least-recently-used titles, never
      // the immediately previous film if avoidable.
      const order=new Map(room.usedFilms.map((t,i)=>[filmKey(t),i]));
      const last=room.usedFilms.length
        ? filmKey(room.usedFilms[room.usedFilms.length-1]) : null;
      let cand=[...pool].sort((a,b)=>
        (order.get(filmKey(a.title))??-1)-(order.get(filmKey(b.title))??-1));
      if(cand.length>1) cand=cand.filter(f=>filmKey(f.title)!==last);
      refill=cand.slice(0, Math.min(10, cand.length));
      room.filmDeckReuse=true; // deck titles are used; don't filter them out
    }
    room.filmDeck=impShuffle(refill.map(f=>f.title));
  }
  const film=byKey.get(filmKey(room.filmDeck.pop()));
  if(!room.filmDeck.length) room.filmDeckReuse=false;
  markFilmUsed(room, film.title); // swapped-away films stay used too
  return film;
}

function normalizeImposter(room){
  if(!ALL_GAME_TYPES.includes(room.gameType)){ room.gameType='keri'; delete room.wrong;
    // Deleted/unknown game: back to lobby, never stuck.
    if(String(room.phase||'').startsWith('mini-')||String(room.phase||'').startsWith('wh-')||String(room.phase||'').startsWith('peru-')||String(room.phase||'').startsWith('wink-')||String(room.phase||'').startsWith('higher-')||String(room.phase||'').startsWith('wrong-')||String(room.phase||'').startsWith('prove-')||String(room.phase||'').startsWith('para-')||String(room.phase||'').startsWith('tourney-')||String(room.phase||'').startsWith('duel-')){ room.phase='lobby'; room.deadline=null;
      room.punishment=null; room.punishmentOpen=false; room.punishmentReady=false; } }
  if(!room.imposter || typeof room.imposter!=='object') room.imposter={};
  const im=room.imposter;
  if(!IMP_CATEGORIES.includes(im.category)) im.category='mixed';
  if(![3,5].includes(im.rounds)) im.rounds=3;
  if(![1,2].includes(im.imposterCount)) im.imposterCount=1;
  if(!['clue','draw'].includes(im.variant)) im.variant='clue';
  if(!im.drawings || typeof im.drawings!=='object') im.drawings={};
  if(!im.drawDrafts || typeof im.drawDrafts!=='object') im.drawDrafts={};
  if(!Array.isArray(im.drawHistory)) im.drawHistory=[];
  if(![1,2,3].includes(im.drawRound)) im.drawRound=1;
  im.drawRounds=3;
  if(!im.scores || typeof im.scores!=='object') im.scores={};
  if(!Array.isArray(im.usedWords)) im.usedWords=[];
  if(!Array.isArray(im.order)) im.order=[];
  if(!Array.isArray(im.imposterIds)) im.imposterIds=[];
  if(!im.votes || typeof im.votes!=='object') im.votes={};
  delete im.suspicions; // suspicion meter removed; clean legacy rooms
  if(!im.powers || typeof im.powers!=='object') im.powers={};
  if(im.round==null) im.round=0;
  if(im.clueIndex==null) im.clueIndex=0;
  // Each word goes 3 clue rounds before discussion/vote/reveal.
  im.clueRounds=3;
  if(![1,2,3].includes(im.clueRound)) im.clueRound=1;
  if(!Array.isArray(im.history)) im.history=[];
  if(!im.imposterQueue || typeof im.imposterQueue!=='object') im.imposterQueue={queue:[],acted:[]};
  seedImposterQueueMidGame(room, im);
  if(!Array.isArray(im.clueBase)) im.clueBase=[];
  // Legacy clue rooms (no timer) get a fresh 30s for the current person.
  if(room.phase==='imp-clue' && !room.deadline) room.deadline=Date.now()+IMP_CLUE_SEC*1000;
  return im;
}
function impPool(im){
  if(im.category==='mixed') return Object.values(IMPOSTER_WORDS).flat();
  return IMPOSTER_WORDS[im.category]||[];
}
function impPoolEntries(im){
  if(im.category==='mixed')
    return Object.entries(IMPOSTER_WORDS).flatMap(([cat,pairs])=>pairs.map(pair=>({pair,cat})));
  return (IMPOSTER_WORDS[im.category]||[]).map(pair=>({pair,cat:im.category}));
}
function impClueOrder(room){
  // Everyone clues once per clue round; the starting position rotates
  // through the whole group across clue rounds/words (equal chance).
  const im=normalizeImposter(room);
  const ids=room.players.map(p=>p.id);
  im.clueBase=im.clueBase.filter(id=>ids.includes(id));
  for(const id of impShuffle(ids.filter(id=>!im.clueBase.includes(id)))) im.clueBase.push(id);
  if(!im.clueBase.length) return [];
  const offset=(((im.round||1)-1)*3+((im.clueRound||1)-1))%im.clueBase.length;
  return [...im.clueBase.slice(offset), ...im.clueBase.slice(0,offset)];
}
function setupImpRound(room){
  const im=normalizeImposter(room);
  let pool=impPoolEntries(im).filter(e=>!im.usedWords.includes(e.pair[0]));
  if(!pool.length){ im.usedWords=[]; pool=impPoolEntries(im); }
  im.clueRound=1;
  const entry=pick(pool), pair=entry.pair;
  im.secretWord=pair[0]; im.similarWord=pair[1]; im.wordCategory=entry.cat; im.usedWords.push(pair[0]);
  im.powers={};
  const count=Math.min(im.imposterCount, Math.max(1,room.players.length-2));
  // Equal chance: imposter rotates through everyone before repeats
  // (double imposter likewise); queue survives across games in room.
  const impPick=fairPick(im.imposterQueue, room.players.map(p=>p.id), count);
  im.imposterQueue=impPick.state; im.imposterIds=impPick.picked;
  im.order=impClueOrder(room);
  im.clueIndex=0; im.votes={}; im.reveal=null; im.guessOptions=null; im.guessBy=null; im.guessResult=null;
  im.drawings={}; im.drawDrafts={}; im.drawHistory=[]; im.drawRound=1;
  if(im.variant==='draw'){
    // Drawing variant: same word ellarkkum, Kallan-inu similar word.
    // Ellavarum phone-il varaykkum, pinne drawings TV-yil, vote.
    room.phase='imp-draw'; room.deadline=Date.now()+IMP_DRAW_SEC*1000;
    room.commentary='Kallan Kappalil Thanne! Word '+(im.round||1)+'/'+im.rounds+' · Drawing round 1/3 — padam varakku makkale! 🎨 ('+IMP_DRAW_SEC+' sec)';
  } else {
    room.phase='imp-clue'; room.deadline=Date.now()+IMP_CLUE_SEC*1000;
    const first=room.players.find(p=>p.id===im.order[0]);
    room.commentary='Kallan Kappalil Thanne! Word '+(im.round||1)+'/'+im.rounds+' · Clue round 1/3 — '+(first?first.name+' clue parayu!':'Clue parayu!')+' (30 sec)';
  }
  room.lastActivity=Date.now();
}
function startImposter(room){
  const im=normalizeImposter(room);
  if(room.players.length<4) return 'Minimum 4 kalikkar venam Kallan Kappalil Thanne-inu!';
  if(im.imposterCount===2 && room.players.length<6) return 'Double imposter-inu minimum 6 kalikkar venam (8+ aanu best)!';
  im.round=1; im.scores={}; im.usedWords=[]; im.history=[]; im.clueBase=impShuffle(room.players.map(p=>p.id));
  room.players.forEach(p=>im.scores[p.id]=0);
  room.winner=null; room.punishment=null; room.punishmentOpen=false; room.punishmentReady=false;
  setupImpRound(room);
  return null;
}
function impCurrentClueId(room){ const im=normalizeImposter(room); return im.order[im.clueIndex]||null; }
function impAdvanceClue(room){
  const im=normalizeImposter(room);
  im.clueIndex++;
  // Skip anyone who left mid-round.
  while(im.clueIndex<im.order.length && !room.players.some(p=>p.id===im.order[im.clueIndex])) im.clueIndex++;
  if(im.clueIndex>=im.order.length && im.clueRound<im.clueRounds){
    // Same secret/similar word, next clue round: everyone clues again.
    im.clueRound++;
    im.order=impClueOrder(room);
    im.clueIndex=0;
    while(im.clueIndex<im.order.length && !room.players.some(p=>p.id===im.order[im.clueIndex])) im.clueIndex++;
    room.phase='imp-clue'; room.deadline=Date.now()+IMP_CLUE_SEC*1000;
    const first=room.players.find(p=>p.id===im.order[im.clueIndex]);
    room.commentary='Clue round '+im.clueRound+'/3! Ore word thanne — '+(first?first.name+' clue parayu!':'Clue parayu!')+' (30 sec)';
  } else if(im.clueIndex>=im.order.length){
    // 3 clue rounds done: straight to voting, no discussion timer.
    impToVoting(room);
    room.commentary='3 clue round kazhinju! Vote cheyyu makkale — aara imposter?';
  } else {
    room.deadline=Date.now()+IMP_CLUE_SEC*1000;
    const next=room.players.find(p=>p.id===im.order[im.clueIndex]);
    room.commentary=(next?next.name+' clue parayu!':'Adutha clue parayu!')+' (30 sec)';
  }
  room.lastActivity=Date.now();
}
function impDrawSubmit(room, player, rawStrokes){
  const im=normalizeImposter(room);
  if(room.phase!=='imp-draw') return;
  im.drawings[player.id]=whSanitizeStrokes(rawStrokes);
  delete im.drawDrafts[player.id];
  room.lastActivity=Date.now();
  if(room.players.length && room.players.every(p=>im.drawings[p.id])) impDrawToVoting(room);
}
function impDrawDraft(room, player, rawStrokes, clear){
  const im=normalizeImposter(room);
  if(room.phase!=='imp-draw' || im.drawings[player.id]) return;
  const clean=whSanitizeStrokes(rawStrokes);
  if(!clean.length && (im.drawDrafts[player.id]||[]).length && !clear) return;
  im.drawDrafts[player.id]=clean;
}
function impDrawToVoting(room){
  const im=normalizeImposter(room);
  // Deadline/host skip: draft undenkil athu, illenkil blank drawing.
  for(const p of room.players) if(!im.drawings[p.id]) im.drawings[p.id]=im.drawDrafts[p.id]||[];
  im.drawDrafts={};
  im.drawHistory.push({ round:im.drawRound, drawings:{...im.drawings} });
  if(im.drawRound<im.drawRounds){
    // Ellarkkum veendum chance: same word, puthiya canvas, adutha round.
    im.drawRound++; im.drawings={};
    room.phase='imp-draw'; room.deadline=Date.now()+IMP_DRAW_SEC*1000;
    room.commentary='Drawing round '+im.drawRound+'/3! Ore word thanne — veendum varakku makkale! 🎨 ('+IMP_DRAW_SEC+' sec)';
    room.lastActivity=Date.now();
    return;
  }
  impToVoting(room);
  room.commentary='3 drawing round kazhinju! Drawings nokku makkale! 🎨 Aara Kallan? Vote cheyyu!';
}
function impToVoting(room){
  normalizeImposter(room);
  room.phase='imp-vote'; room.deadline=null;
  room.commentary='Vote cheyyu makkale! Aara imposter?';
  room.lastActivity=Date.now();
}
function impReveal(room){
  const im=normalizeImposter(room);
  const counts={};
  for(const target of Object.values(im.votes)) counts[target]=(counts[target]||0)+1;
  // NEBIN rule: even ONE correct vote catches that imposter (no majority
  // needed). A correct vote = a non-imposter voting for an imposter.
  // Escaped only when there are zero correct votes against them.
  const correctVoterIds=Object.entries(im.votes)
    .filter(([voter,target])=>!im.imposterIds.includes(voter) && im.imposterIds.includes(target))
    .map(([voter])=>voter);
  const caught=im.imposterIds.filter(id=>correctVoterIds.some(v=>im.votes[v]===id));
  const points={};
  const add=(id,n)=>{ if(room.players.some(p=>p.id===id)){ points[id]=(points[id]||0)+n; im.scores[id]=(im.scores[id]||0)+n; } };
  if(caught.length){
    correctVoterIds.forEach(voter=>add(voter,5));
    // Any second imposter nobody correctly voted for still gets a small bonus.
    im.imposterIds.filter(id=>!caught.includes(id)).forEach(id=>add(id,5));
  } else {
    im.imposterIds.forEach(id=>add(id,10));
  }
  im.reveal={ secretWord:im.secretWord, similarWord:im.similarWord,
    imposterIds:[...im.imposterIds], caughtIds:caught, correctVoterIds,
    votes:{...im.votes}, counts, points,
    funnyComment:impFunnyComment(im, caught.length?'caught':'escaped') };
  if(!im.history.some(h=>h.round===im.round))
    im.history.push({ round:im.round, secretWord:im.secretWord, similarWord:im.similarWord,
      imposterIds:[...im.imposterIds], caughtIds:caught, correctVoterIds,
      votes:{...im.votes}, counts:{...counts}, points });
  if(caught.length){
    // Caught imposter gets one guess from 4 options for +5.
    const others=impShuffle(impPool(im).map(p=>p[0]).filter(w=>w!==im.secretWord && w!==im.similarWord)).slice(0,3);
    im.guessOptions=impShuffle([im.secretWord,...others]);
    im.guessBy=caught[0]; im.guessResult=null;
    room.phase='imp-guess'; room.deadline=Date.now()+45000;
    room.commentary='Imposter pidichu! Oru correct vote mathi. Word guess cheythaal +5 point.';
  } else {
    room.phase='imp-reveal'; room.deadline=null;
    room.commentary='Imposter rakshapettu! +10 point.';
  }
  room.lastActivity=Date.now();
}
function impGuess(room, player, word){
  const im=normalizeImposter(room);
  if(room.phase!=='imp-guess' || im.guessBy!==player.id) return;
  const correct=word===im.secretWord;
  im.guessResult={ playerId:player.id, word:String(word||''), correct, points:correct?5:0 };
  if(correct){ im.scores[player.id]=(im.scores[player.id]||0)+5;
    if(im.reveal) im.reveal.points[player.id]=(im.reveal.points[player.id]||0)+5;
    const hist=im.history.find(h=>h.round===im.round);
    if(hist) hist.points[player.id]=(hist.points[player.id]||0)+5; }
  if(im.reveal) im.reveal.funnyComment=impFunnyComment(im, correct?'guessed':'guessWrong');
  room.phase='imp-reveal'; room.deadline=null;
  room.commentary=correct?'Word kandu pidichu! Imposter-inu +5.':'Guess thetti! Point illa.';
  room.lastActivity=Date.now();
}
function impNextRound(room){
  const im=normalizeImposter(room);
  if(room.phase!=='imp-reveal') return;
  if(im.round>=im.rounds){
    room.phase='imp-finished'; room.deadline=null;
    room.commentary='Kallan Kappalil Thanne kazhinju!';
    // Lowest-score player(s) go straight into punishment session.
    room.punishment=freshPunishment(room);
    room.punishmentOpen=true; room.punishmentReady=true;
  } else {
    im.round++; setupImpRound(room);
  }
  room.lastActivity=Date.now();
}
function impDeadline(room, now){
  // Legacy discussion rooms go straight to voting.
  if(room.phase==='imp-discuss'){ impToVoting(room); return true; }
  if(!room.deadline || now<room.deadline) return false;
  // 30s clue time over: auto-advance to the next person / clue round / vote.
  if(room.phase==='imp-clue'){ impAdvanceClue(room); return true; }
  if(room.phase==='imp-draw'){ impDrawToVoting(room); return true; }
  if(room.phase==='imp-guess'){ const im=normalizeImposter(room);
    im.guessResult={playerId:im.guessBy,word:'',correct:false,points:0};
    if(im.reveal) im.reveal.funnyComment=impFunnyComment(im,'guessWrong');
    room.phase='imp-reveal'; room.deadline=null; room.commentary='Guess time kazhinju!'; return true; }
  return false;
}
function impRemovePlayer(room, playerId){
  const im=normalizeImposter(room);
  fairQueueRemove(im.imposterQueue, playerId);
  im.clueBase=im.clueBase.filter(id=>id!==playerId);
  delete im.votes[playerId]; delete im.powers[playerId]; delete im.drawings[playerId]; delete im.drawDrafts[playerId];
  for(const [v,t] of Object.entries(im.votes)) if(t===playerId) delete im.votes[v];
  if(room.phase==='imp-clue' && impCurrentClueId(room)===playerId) impAdvanceClue(room);
  if(room.phase==='imp-draw' && room.players.length && room.players.every(p=>im.drawings[p.id])) impDrawToVoting(room);
  if(room.phase==='imp-vote' && room.players.length && room.players.every(p=>im.votes[p.id])) impReveal(room);
}
// Kallan special powers: imposter-only, once per word each, server-enforced.
// Skip = skip own clue turn stealthily; Hint = real category + word length.
function impPower(room, player, power){
  const im=normalizeImposter(room);
  if(!['imp-clue','imp-draw','imp-vote'].includes(room.phase)) return;
  if(!im.imposterIds.includes(player.id)) return;
  const pw=im.powers[player.id]||(im.powers[player.id]={skipUsed:false,hintUsed:false,hint:null});
  if(power==='hint' && !pw.hintUsed){
    pw.hintUsed=true;
    const letters=String(im.secretWord||'').replace(/[^A-Za-z]/g,'').length;
    pw.hint='Category: '+(IMP_CATEGORY_LABELS[im.wordCategory]||IMP_CATEGORY_LABELS[im.category]||'Mixed')+' · Sheri word '+letters+' letters';
    room.lastActivity=Date.now();
  } else if(power==='skip' && !pw.skipUsed && room.phase==='imp-clue' && impCurrentClueId(room)===player.id){
    pw.skipUsed=true;
    impAdvanceClue(room); // generic next-clue commentary, no reveal
  }
}
// ---- Two inbuilt mini games (same room/players; Emoji Padam deleted) ----
const MINI_GAMES = ['dialogue'];
const MINI_LABELS = {dialogue:'Dialogue Master'};
const ALL_GAME_TYPES = ['keri','imposter',...MINI_GAMES,'whispers','peru','wink','higher','prove','para','tournament','duel'];
function normalizeMini(room){
  if(!room.mini || typeof room.mini!=='object') room.mini={};
  const m=room.mini;
  if(!Number.isInteger(m.rounds) || m.rounds<3 || m.rounds>20) m.rounds=5;
  if(!m.actorQueue || typeof m.actorQueue!=='object') m.actorQueue={queue:[],acted:[]};
  if(!m.scores || typeof m.scores!=='object') m.scores={};
  if(!Array.isArray(m.used)) m.used=[];
  if(!m.deckByGame || typeof m.deckByGame!=='object') m.deckByGame={};
  if(!m.currentSetByGame || typeof m.currentSetByGame!=='object') m.currentSetByGame={};
  if(!m.lastSetByGame || typeof m.lastSetByGame!=='object') m.lastSetByGame={};
  if(!m.votes || typeof m.votes!=='object') m.votes={};
  if(!m.voteTimes || typeof m.voteTimes!=='object') m.voteTimes={};
  if(m.round==null) m.round=0;
  if(m.actorIndex==null) m.actorIndex=0;
  return m;
}
function miniPool(room){ return MINI_DATA[room.gameType] || []; }
function miniShuffleOptions(item){
  const opts=item.options.map((text,i)=>({text,correct:i===item.a}));
  const shuffled=impShuffle(opts);
  return {options:shuffled.map(o=>o.text), answer:shuffled.findIndex(o=>o.correct)};
}
// Shuffled deck per mini game, kept across restarts in the same room:
// questions never repeat within a game, and the next game draws from
// the remaining deck (refilled excluding the previous game's set), so
// the same set — in fact any of last game's questions — does not come
// back next game while the pool allows it (Dialogue pool is 60).
function miniDeck(room){
  const m=normalizeMini(room), pool=miniPool(room), gt=room.gameType;
  let deck=Array.isArray(m.deckByGame[gt]) ? m.deckByGame[gt] : [];
  deck=[...new Set(deck.filter(i=>Number.isInteger(i) && i>=0 && i<pool.length))];
  m.deckByGame[gt]=deck;
  return deck;
}
function miniRefillDeck(room, avoid){
  const m=normalizeMini(room), pool=miniPool(room), deck=miniDeck(room);
  const avoidSet=new Set([...deck, ...(avoid||[])]);
  let fresh=impShuffle(pool.map((_,i)=>i).filter(i=>!avoidSet.has(i)));
  // Pool too small to avoid everything: add back older questions, but
  // never ones already used in the current game.
  if(deck.length+fresh.length < Math.min(m.rounds, pool.length)){
    const extra=impShuffle(pool.map((_,i)=>i).filter(i=>
      !deck.includes(i) && !fresh.includes(i) && !(m.used||[]).includes(i)));
    fresh=fresh.concat(extra);
  }
  deck.push(...fresh);
  return deck;
}
function prepareMiniDeck(room){
  const m=normalizeMini(room), pool=miniPool(room);
  if(miniDeck(room).length < Math.min(m.rounds, pool.length))
    miniRefillDeck(room, m.lastSetByGame[room.gameType]||[]);
}
function nextMiniIndex(room){
  const m=normalizeMini(room);
  let deck=miniDeck(room);
  if(!deck.length)
    deck=miniRefillDeck(room, [...(m.used||[]),
      ...(m.lastSetByGame[room.gameType]||[])]);
  if(!deck.length) deck=miniRefillDeck(room, m.used||[]);
  const idx=deck.shift();
  m.used.push(idx);
  if(!Array.isArray(m.currentSetByGame[room.gameType]))
    m.currentSetByGame[room.gameType]=[];
  m.currentSetByGame[room.gameType].push(idx);
  m.lastGameType=room.gameType;
  return idx;
}
function setupMiniRound(room){
  const m=normalizeMini(room);
  const pool=miniPool(room);
  const idx=nextMiniIndex(room);
  const item=pool[idx];
  m.votes={}; m.voteTimes={}; m.questionStartedAt=null; m.reveal=null; m.clue=null; m.prompt=null; m.options=null; m.answer=null;
  m.secretWord=null; m.actorId=null;
  if(room.gameType==='dialogue'){
    const s=miniShuffleOptions(item);
    m.prompt=item.q; m.options=s.options; m.answer=s.answer;
    room.phase='mini-question'; m.questionStartedAt=Date.now(); room.deadline=Date.now()+45000;
    room.commentary=MINI_LABELS[room.gameType]+'! Phone-il answer thiranjedukku.';
  }
  room.lastActivity=Date.now();
}
function startMini(room){
  const m=normalizeMini(room);
  if(room.players.length<3) return 'Minimum 3 kalikkar venam '+MINI_LABELS[room.gameType]+'-inu!';
  // Remember the set just played (finished or abandoned) so the deck
  // refill for this game excludes it; deck itself survives restart.
  const prevSet=(Array.isArray(m.currentSetByGame[room.gameType])
      && m.currentSetByGame[room.gameType].length)
    ? [...m.currentSetByGame[room.gameType]]
    : ((!m.lastGameType || m.lastGameType===room.gameType) ? [...m.used] : []);
  m.lastSetByGame[room.gameType]=prevSet;
  m.currentSetByGame[room.gameType]=[];
  m.round=1; m.scores={}; m.used=[]; m.actorIndex=0;
  if(![3,5,10].includes(m.rounds)) m.rounds=m.roundsSetting||5;
  prepareMiniDeck(room);
  room.players.forEach(p=>m.scores[p.id]=0);
  room.winner=null; room.punishment=null; room.punishmentOpen=false; room.punishmentReady=false;
  setupMiniRound(room);
  return null;
}
function miniVoters(room){
  const m=normalizeMini(room);
  return room.players;
}
function miniReveal(room){
  const m=normalizeMini(room);
  if(room.phase!=='mini-question') return;
  const points={};
  const add=(id,n)=>{ if(room.players.some(p=>p.id===id)){ points[id]=(points[id]||0)+n; m.scores[id]=(m.scores[id]||0)+n; } };
  // Speed scoring: 10-point pool split among correct answers by speed
  // rank (server timestamps) — fastest gets the biggest share.
  const correctIds=Object.entries(m.votes)
    .filter(([pid,choice])=>choice===m.answer && room.players.some(p=>p.id===pid))
    .sort((a,b)=>(m.voteTimes[a[0]]||Infinity)-(m.voteTimes[b[0]]||Infinity))
    .map(([pid])=>pid);
  const correctCount=correctIds.length;
  const speedRank={}; const answerMs={};
  if(correctCount){
    const n=correctCount, weights=correctIds.map((_,i)=>n-i);
    const totalW=weights.reduce((x,y)=>x+y,0);
    const shares=weights.map(w=>10*w/totalW);
    const pts=shares.map(x=>Math.floor(x));
    let left=10-pts.reduce((x,y)=>x+y,0);
    const byFrac=shares.map((x,i)=>[x-Math.floor(x),i]).sort((a,b)=>b[0]-a[0]||a[1]-b[1]);
    for(let k=0;k<left;k++) pts[byFrac[k%byFrac.length][1]]++;
    correctIds.forEach((pid,i)=>{ speedRank[pid]=i+1;
      answerMs[pid]=m.questionStartedAt&&m.voteTimes[pid]?Math.max(0,m.voteTimes[pid]-m.questionStartedAt):null;
      if(pts[i]>0) add(pid,pts[i]); else points[pid]=points[pid]||0; });
  }
  m.reveal={ answer:m.answer, answerText:m.options?m.options[m.answer]:null,
    secretWord:null,
    actorId:m.actorId, clue:m.clue, votes:{...m.votes}, points, correctCount,
    speedRank, answerMs, fastestId:correctIds[0]||null };
  room.phase='mini-reveal'; room.deadline=null;
  room.commentary=correctCount?'Adipoli! Correct answer kitti!':'Aarkkum kittiyilla makkale!';
  room.lastActivity=Date.now();
}
function miniAnswer(room, player, choice){
  const m=normalizeMini(room);
  if(room.phase!=='mini-question') return;
  if(!miniVoters(room).some(p=>p.id===player.id)) return;
  if(!Number.isInteger(choice) || !m.options || choice<0 || choice>=m.options.length) return;
  m.votes[player.id]=choice; m.voteTimes[player.id]=Date.now();
  if(miniVoters(room).every(p=>m.votes[p.id]!=null)) miniReveal(room);
  room.lastActivity=Date.now();
}
function miniNextRound(room){
  const m=normalizeMini(room);
  if(room.phase!=='mini-reveal') return;
  if(m.round>=m.rounds){
    room.phase='mini-finished'; room.deadline=null;
    room.commentary=MINI_LABELS[room.gameType]+' kazhinju!';
    room.punishment=freshPunishment(room);
    room.punishmentOpen=true; room.punishmentReady=true;
  } else { m.round++; setupMiniRound(room); }
  room.lastActivity=Date.now();
}
function miniDeadline(room, now){
  if(!room.deadline || now<room.deadline) return false;
  if(room.phase==='mini-question'){ miniReveal(room); return true; }
  return false;
}
function miniRemovePlayer(room, playerId){
  const m=normalizeMini(room);
  fairQueueRemove(m.actorQueue, playerId);
  delete m.votes[playerId]; delete m.voteTimes[playerId];
  if(room.phase==='mini-question' && miniVoters(room).length
      && miniVoters(room).every(p=>m.votes[p.id]!=null)) miniReveal(room);
}
// Authoritative score-card ordering: highest first, competition
// ranking for ties (1, 1, 3), every current player/team included.
function rankedScoreList(rows){
  const sorted=[...rows].sort((a,b)=>b.score-a.score);
  let rank=0, prev=null;
  sorted.forEach((row,i)=>{ if(row.score!==prev){ rank=i+1; prev=row.score; } row.rank=rank; });
  return sorted;
}
function rankedTeamScores(scores, tc){
  return rankedScoreList([...Array(tc).keys()].map(team=>({team,score:scores[team]||0})));
}
function publicMini(room, viewer){
  const m=normalizeMini(room);
  const meId=viewer.playerId||null;
  const scoreList=rankedScoreList(room.players.map(p=>({playerId:p.id,name:p.name,avatar:p.avatar||null,score:m.scores[p.id]||0})));
  const isActor=!!(meId && meId===m.actorId);
  return {
    label:MINI_LABELS[room.gameType]||null, rounds:m.rounds, round:m.round||0,
    prompt:m.prompt||null,
    options: m.options||null,
    clue:m.clue||null, actorId:m.actorId||null,
    mySecret: null,
    myVote: meId && m.votes[meId]!=null ? m.votes[meId] : null,
    votedIds:Object.keys(m.votes), voterCount:miniVoters(room).length,
    scores:scoreList,
    reveal: ['mini-reveal','mini-finished'].includes(room.phase) ? m.reveal : null,
    winners: room.phase==='mini-finished' && scoreList.length
      ? scoreList.filter(s=>s.score===scoreList[0].score) : null,
  };
}


// ---- Peru Sthalam Sadhanam: letter + 5 Malayali categories ----
// Everyone types, on their own phone, a Peru (person name), Kerala
// sthalam (place), Veetile sadhanam (thing at home), Animal/Bird and
// Paattu (song name) starting with the round letter. Answers stay
// private during play. Then HOST REVIEW: TV/host accepts/rejects each
// word (valid letter answers pre-accepted, blank/wrong-letter
// pre-rejected, host can override). Only when the host taps
// "Results kaanikku" are scores applied. Duplicate words (AI-style
// fuzzy Manglish matching, local — haripad = haripaad) split the
// 10 points equally among the players who wrote them.
const PERU_CATEGORIES = [
  {key:'peru', label:'Peru', icon:'🧑'},
  {key:'sthalam', label:'Kerala sthalam', icon:'🌴'},
  {key:'sadhanam', label:'Veetile sadhanam', icon:'🏠'},
  {key:'animal', label:'Animal / Bird', icon:'🐘'},
  {key:'paattu', label:'Paattu', icon:'🎵'},
];
// Common letters only (no Q/X/Z); shuffled deck, no repeat until the
// deck cycles, deck survives restarts in the same room.
const PERU_LETTERS = 'ABCDEFGHIJKLMNOPRSTUVWY'.split('');
function normalizePeru(room){
  if(!room.peru || typeof room.peru!=='object') room.peru={};
  const p=room.peru;
  if(![3,5,10].includes(p.rounds)) p.rounds=5;
  if(![45,60,90].includes(p.timerSec)) p.timerSec=60;
  if(!p.scores || typeof p.scores!=='object') p.scores={};
  if(!p.answers || typeof p.answers!=='object') p.answers={};
  if(!p.submitted || typeof p.submitted!=='object') p.submitted={};
  if(!Array.isArray(p.letterDeck)) p.letterDeck=[];
  if(!Array.isArray(p.roster)) p.roster=[];
  p.letterDeck=[...new Set(p.letterDeck.filter(l=>PERU_LETTERS.includes(l)))];
  if(p.round==null) p.round=0;
  if(p.letter!=null && !PERU_LETTERS.includes(p.letter)) p.letter=null;
  if(p.reveal!=null && typeof p.reveal!=='object') p.reveal=null;
  if(p.review!=null && typeof p.review!=='object') p.review=null;
  // Legacy rooms mid-reveal (pre-review build): cells have no accepted
  // flag — derive it so results render and cancel still works.
  if(p.reveal && Array.isArray(p.reveal.rows)){
    for(const row of p.reveal.rows){
      if(!Array.isArray(row.cells)) row.cells=[];
      for(const cell of row.cells){
        if(cell.accepted==null) cell.accepted=!!cell.valid && !cell.cancelled;
        if(cell.duplicate==null) cell.duplicate=false;
        if(cell.dupSize==null) cell.dupSize=cell.duplicate?2:1;
      }
    }
  }
  // Room parked in review without review data (legacy/corrupt):
  // rebuild defaults from the submitted answers, never stuck.
  if(room.phase==='peru-review' && (!p.review || !Array.isArray(p.review.rows))){
    p.review=peruBuildReview(room);
  } else if(room.phase==='peru-review' && p.review){
    peruAnnotateReview(p.review); // live room: split preview + totals
  }
  return p;
}
// Ella kalikkarum results-il kananam — exited / no-submit aalum.
// Roster snapshot start-il edukkkum, puthiya aal vannal add cheyyum.
function peruRoster(room){
  const p=room.peru||{};
  const byId=new Map();
  for(const r of (Array.isArray(p.roster)?p.roster:[]))
    if(r && r.id) byId.set(r.id,{id:r.id,name:r.name,avatar:r.avatar||null});
  for(const pl of (room.players||[]))
    byId.set(pl.id,{id:pl.id,name:pl.name,avatar:pl.avatar||null});
  // Answers submit cheytha aal roster-il illenkilum (legacy) keep.
  for(const id of Object.keys(p.answers||{}))
    if(!byId.has(id)) byId.set(id,{id,name:'Kalikaran',avatar:null});
  return [...byId.values()];
}
function peruDrawLetter(room){
  const p=normalizePeru(room);
  if(!p.letterDeck.length){
    p.letterDeck=impShuffle(PERU_LETTERS);
    // Avoid the same letter twice in a row across a reshuffle.
    if(p.letter && p.letterDeck[p.letterDeck.length-1]===p.letter && p.letterDeck.length>1){
      const t=p.letterDeck[0]; p.letterDeck[0]=p.letterDeck[p.letterDeck.length-1];
      p.letterDeck[p.letterDeck.length-1]=t;
    }
  }
  return p.letterDeck.pop();
}
function setupPeruRound(room){
  const p=normalizePeru(room);
  p.letter=peruDrawLetter(room);
  p.answers={}; p.submitted={}; p.reveal=null; p.review=null;
  room.phase='peru-play'; room.deadline=Date.now()+p.timerSec*1000;
  room.commentary='Letter '+p.letter+'! Peru, sthalam, sadhanam, animal, paattu — phone-il ezhuthu! 🔤';
  room.lastActivity=Date.now();
}
function startPeru(room){
  const p=normalizePeru(room);
  if(room.players.length<3) return 'Minimum 3 kalikkar venam Peru Sthalam Sadhanam-inu!';
  p.round=1; p.scores={};
  p.roster=room.players.map(pl=>({id:pl.id,name:pl.name,avatar:pl.avatar||null}));
  room.players.forEach(pl=>p.scores[pl.id]=0);
  room.winner=null; room.punishment=null; room.punishmentOpen=false; room.punishmentReady=false;
  setupPeruRound(room);
  return null;
}
function peruNormAnswer(text){
  return String(text||'').trim().toLowerCase().replace(/[^a-z0-9 ]/g,' ')
    .replace(/\s+/g,' ').trim();
}
function peruValidAnswer(text, letter){
  const clean=String(text||'').trim();
  if(clean.length<2) return false;
  const first=clean.replace(/^[^A-Za-z]+/,'').charAt(0).toUpperCase();
  return first===letter;
}
// AI-style fuzzy normalisation for Manglish spelling variants:
// haripad = haripaad, kochi = kochii, thrissur = trissur,
// kozhikode = koshikode, chalakudy = chalakkudy.
function peruFuzzyNorm(text){
  let s=String(text||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  s=s.replace(/ph/g,'f').replace(/zh/g,'sh').replace(/sh/g,'s')
     .replace(/ch/g,'c').replace(/th/g,'t').replace(/ck/g,'k')
     .replace(/q/g,'k').replace(/x/g,'ks').replace(/w/g,'v');
  s=s.replace(/ee/g,'i').replace(/oo/g,'u');
  s=s.replace(/([aeiou])\1+/g,'$1');          // double vowels collapse
  s=s.replace(/([^aeiou0-9])\1+/g,'$1');      // double consonants collapse
  if(s.length>3 && s.endsWith('h')) s=s.slice(0,-1);
  if(s.endsWith('y')) s=s.slice(0,-1)+'i';
  return s;
}
function peruEditDistance(a,b){
  const m=a.length, n=b.length;
  if(Math.abs(m-n)>2) return 99;
  let prev=Array.from({length:n+1},(_,j)=>j);
  for(let i=1;i<=m;i++){
    const cur=[i];
    for(let j=1;j<=n;j++){
      cur[j]=Math.min(prev[j]+1, cur[j-1]+1, prev[j-1]+(a[i-1]===b[j-1]?0:1));
    }
    prev=cur;
  }
  return prev[n];
}
function peruTokenFuzzy(a,b){
  const na=peruFuzzyNorm(a), nb=peruFuzzyNorm(b);
  if(!na || !nb) return false;
  if(na===nb) return true;
  const minLen=Math.min(na.length,nb.length);
  if(na[0]!==nb[0]){
    // Long word-inte first vowel variant same word aanu:
    // Earattupetta = Eerattupetta = Irattupetta (ea/ee/i thudakkam).
    // Cheriya words (Eaman/Iman pole) merge cheyyilla: minLen>=7.
    if(minLen>=7 && /^[aeiou]/.test(na) && /^[aeiou]/.test(nb)){
      const sa=na.replace(/^[aeiou]+/,''), sb=nb.replace(/^[aeiou]+/,'');
      return sa===sb || peruEditDistance(sa,sb)<=1;
    }
    return false;
  }
  if(minLen>=8) return peruEditDistance(na,nb)<=2;
  if(minLen>=5) return peruEditDistance(na,nb)<=1;
  return false;
}
function peruFuzzyDuplicate(a,b){
  const na=peruFuzzyNorm(a), nb=peruFuzzyNorm(b);
  if(!na || !nb) return false;
  // Numbered answers (name0 vs name1) are different words, not typos.
  const da=String(a).match(/\d+/g), db=String(b).match(/\d+/g);
  if((da||db) && (!da || !db || da.join(',')!==db.join(','))) return false;
  // Identical after spelling/spacing normalisation = same word/phrase.
  if(na===nb) return true;
  // Joined vs spaced spelling-um same: "Earattu petta" =
  // "Eerattupetta". Full-string fuzzy (spaces fuzzyNorm kalayum).
  if(peruTokenFuzzy(a,b)) return true;
  const ta=peruNormAnswer(a).split(' ').filter(Boolean);
  const tb=peruNormAnswer(b).split(' ').filter(Boolean);
  // Multi-word answers with different meanings are NOT duplicates just
  // because they share a word ("Giraafe nte mon" vs "Giraafinte
  // uppupa"). Fuzzy matching applies to single words, or to the same
  // full phrase with spelling variants only: same word count and
  // every word matching its counterpart.
  if(ta.length!==tb.length) return false;
  return ta.every((word,i)=>peruTokenFuzzy(word,tb[i]));
}
// Kerala sthalam background search: local dataset (kerala-places.js,
  // districts/taluks/towns/panchayats/villages + aliases). Only a real
  // Kerala place found here is AI-accepted; spelling variants match
  // fuzzy (Haripaad = Haripad, Eerattupetta = Erattupetta). Unknown
  // names are flagged/rejected for host check (host can override).
  const KERALA_PLACE_SET = new Set(KERALA_PLACES.map(x=>peruFuzzyNorm(x)));
  function peruPlaceFuzzy(a,b){
    // Strict: spelling variant mathram, vere sthalam merge aavilla.
    const na=peruFuzzyNorm(a), nb=peruFuzzyNorm(b);
    if(!na || !nb) return false;
    if(na===nb) return true;
    const ta=peruNormAnswer(a).split(' ').filter(Boolean);
    const tb=peruNormAnswer(b).split(' ').filter(Boolean);
    if(ta.length!==tb.length) return peruTokenFuzzy(a,b) && peruEditDistance(na,nb)<=1;
    return ta.every((w,i)=>{
      const x=peruFuzzyNorm(w), y=peruFuzzyNorm(tb[i]);
      if(x===y) return true;
      if(Math.min(x.length,y.length)>=7 && /^[aeiou]/.test(x) && /^[aeiou]/.test(y)){
        const sx=x.replace(/^[aeiou]+/,''), sy=y.replace(/^[aeiou]+/,'');
        return sx===sy || peruEditDistance(sx,sy)<=1;
      }
      return Math.min(x.length,y.length)>=5 && x[0]===y[0] && peruEditDistance(x,y)<=1;
    });
  }
  function peruKeralaPlace(text){
    const clean=String(text||'').trim();
    if(clean.length<2) return null;
    if(KERALA_PLACE_SET.has(peruFuzzyNorm(clean))) return clean;
    // Strip common suffix words players add: "Kochi city", "Haripad town".
    const stripped=clean.replace(/\s+(city|town|village|sthalam|place)$/i,'').trim();
    if(stripped!==clean && KERALA_PLACE_SET.has(peruFuzzyNorm(stripped))) return stripped;
    for(const place of KERALA_PLACES){
      if(peruPlaceFuzzy(clean, place)) return place;
      if(stripped!==clean && peruPlaceFuzzy(stripped, place)) return place;
    }
    return null;
  }
  // AI auto-apply prefill: sensible local heuristics (no external AI
// call). Valid letter + pronounceable word = accept; blank, wrong
// letter, gibberish (triple letters, trailing dots, no vowel, heavy
// consonant clusters, keyboard mash) = reject. Host can override
// every cell; the AI verdict + reason shows on the TV review.
function peruAiVerdict(text, letter, catKey){
  const clean=String(text||'').trim();
  if(clean.length<2) return {accepted:false, reason:'blank / cheruthu'};
  if(!peruValidAnswer(clean,letter)) return {accepted:false, reason:'letter thettu'};
  const lower=clean.toLowerCase();
  if(/\.{2,}$/.test(clean) || /(.)\1\1/.test(lower))
    return {accepted:false, reason:'gibberish pole'};
  const words=lower.replace(/[^a-z ]/g,' ').split(' ').filter(Boolean);
  if(!words.length) return {accepted:false, reason:'word illa'};
  for(const w of words){
    if(w.length>=3 && !/[aeiouy]/.test(w))
      return {accepted:false, reason:'gibberish pole'};
    if(/[^aeiou]{5,}/.test(w))
      return {accepted:false, reason:'gibberish pole'};
    if(/(asdf|qwer|zxcv|hjkl|aaaa|xxxx|zzzz)/.test(w))
      return {accepted:false, reason:'keyboard mash'};
  }
  if(clean.length>32) return {accepted:false, reason:'valare neelam'};
  if(catKey==='sthalam'){
      const place=peruKeralaPlace(clean);
      if(place) return {accepted:true, reason:'Kerala sthalam aanu ✓ '+place};
      return {accepted:false, reason:'Kerala sthalam list-il illa — host check cheyyu'};
    }
    // Known category mismatches the AI catches outright.
  const knownAnimal=['maan','aana','puli','simham','kuthira','patti','poocha','kozhi','thaaravu','meen','paambu','kurangu','mouse','cat','dog','lion','tiger','elephant','monkey','rabbit','deer','horse','cow','goat','pig','hen','duck','fish','snake','frog','bear','wolf','fox','zebra','giraffe'];
  if(catKey==='animal' && words.length===1 && knownAnimal.includes(words[0]))
    return {accepted:true, reason:'animal aanu'};
  return {accepted:true, reason:'sheri pole'};
}
// Duplicate split preview for the review screen: same fuzzy grouping
// as results, so "Maan x2" shows split 5 point BEFORE host taps
// Results, and toggling Accept/Reject re-splits instantly.
// Manual split (host mark): same column-il host 🔀 mark cheytha
// cells oru group aayi split aavum, fuzzy nokkanda. Baaki cells
// auto fuzzy group thanne.
function peruSplitGroups(eligible, catIndex){
  const manual=eligible.filter(r=>r.cells[catIndex].manualSplit);
  const rest=eligible.filter(r=>!(manual.length>=2 && r.cells[catIndex].manualSplit));
  const groups=[];
  if(manual.length>=2) groups.push(manual);
  const parent=rest.map((_,k)=>k);
  const find=k=>parent[k]===k?k:(parent[k]=find(parent[k]));
  for(let a=0;a<rest.length;a++)
    for(let b=a+1;b<rest.length;b++)
      if(peruFuzzyDuplicate(rest[a].cells[catIndex].text, rest[b].cells[catIndex].text)){
        const ra=find(a), rb=find(b);
        if(ra!==rb) parent[ra]=rb;
      }
  const byRoot={};
  rest.forEach((r,k)=>{ const root=find(k); (byRoot[root]=byRoot[root]||[]).push(r); });
  return groups.concat(Object.values(byRoot));
}
function peruAnnotateReview(review){
    if(!review || !Array.isArray(review.rows)) return review;
    // Live room review: refresh Kerala sthalam AI verdict from dataset
    // (host accept/reject toggle maattilla).
    const stIdx=PERU_CATEGORIES.findIndex(c=>c.key==='sthalam');
    if(stIdx>=0 && review.letter) for(const row of review.rows){
      const cell=row.cells && row.cells[stIdx];
      if(cell && cell.text && cell.text.trim().length>=2)
        cell.ai=peruAiVerdict(cell.text, review.letter, 'sthalam');
    }
  PERU_CATEGORIES.forEach((cat,i)=>{
    const eligible=review.rows.filter(r=>r.cells[i] && r.cells[i].accepted
      && r.cells[i].text.trim().length>=2);
    const groups={};
    peruSplitGroups(eligible,i).forEach((members,k)=>{ groups[k]=members; });
    for(const row of review.rows){
      const cell=row.cells[i]; if(!cell) continue;
      cell.duplicate=false; cell.dupSize=1; cell.previewPoints=0; cell.dupNames=[];
    }
    for(const root of Object.keys(groups)){
      const members=groups[root], n=members.length;
      const pts=n===1?10:Math.max(1,Math.round(10/n));
      for(const r of members){
        r.cells[i].duplicate=n>1; r.cells[i].dupSize=n;
        r.cells[i].previewPoints=pts;
        r.cells[i].dupNames=n>1?members.map(m=>m.name):[];
      }
    }
  });
  for(const row of review.rows)
    row.previewTotal=row.cells.reduce((sum,c)=>sum+(c.previewPoints||0),0);
  return review;
}
// Review rows: AI verdict pre-applied to every cell (host overrides).
function peruBuildReview(room){
  const p=room.peru||{};
  return peruAnnotateReview({letter:p.letter, rows:peruRoster(room).map(pl=>{
    const ans=Array.isArray(p.answers&&p.answers[pl.id])?p.answers[pl.id]:[];
    return {playerId:pl.id, name:pl.name, avatar:pl.avatar||null,
      cells:PERU_CATEGORIES.map((cat,i)=>{
        const text=String(ans[i]==null?'':ans[i]).trim().slice(0,40);
        const valid=peruValidAnswer(text,p.letter);
        const ai=peruAiVerdict(text,p.letter,cat.key);
        return {text, valid, accepted:ai.accepted, ai};
      })};
  })});
}
function peruStartReview(room){
  const p=normalizePeru(room);
  if(room.phase!=='peru-play') return;
  p.review=peruBuildReview(room);
  p.reveal=null;
  room.phase='peru-review'; room.deadline=null;
  room.commentary='Host check cheyyunnu... 👀 Oro word-um accept / reject cheyyu!';
  room.lastActivity=Date.now();
}
function peruAccept(room, playerId, catIndex, accepted){
  const p=normalizePeru(room);
  if(room.phase!=='peru-review' || !p.review) return;
  const row=p.review.rows.find(r=>r.playerId===playerId);
  if(!row || !Number.isInteger(catIndex) || !row.cells[catIndex]) return;
  const cell=row.cells[catIndex];
  cell.accepted=accepted==null?!cell.accepted:!!accepted;
  peruAnnotateReview(p.review);
  room.lastActivity=Date.now();
}
function peruAcceptAll(room){
  const p=normalizePeru(room);
  if(room.phase!=='peru-review' || !p.review) return;
  for(const row of p.review.rows)
    for(const cell of row.cells)
      if(cell.text.trim().length>=2) cell.accepted=true;
  peruAnnotateReview(p.review);
  room.commentary='Ellam accept cheythu ✅ Results kaanikku!';
  room.lastActivity=Date.now();
}
function peruSplit(room, playerId, catIndex){
  const p=normalizePeru(room);
  if(room.phase!=='peru-review' || !p.review) return;
  const row=p.review.rows.find(r=>r.playerId===playerId);
  if(!row || !Number.isInteger(catIndex) || !row.cells[catIndex]) return;
  const cell=row.cells[catIndex];
  cell.manualSplit=!cell.manualSplit;
  if(cell.manualSplit) cell.accepted=true;
  peruAnnotateReview(p.review);
  room.lastActivity=Date.now();
}
// Build results from the review: accepted words score, fuzzy-duplicate
// groups split the 10 points equally (2 -> 5, 3 -> 3, 4 -> 3,
// Math.round(10/n), minimum 1). Rejected/blank/cancelled = 0.
function peruBuildReveal(room, cancelledMap){
  const p=normalizePeru(room);
  const review=p.review||peruBuildReview(room);
  const rows=review.rows.map(row=>({
    playerId:row.playerId, name:row.name, avatar:row.avatar||null, total:0,
    cells:row.cells.map((cell,i)=>({
      text:cell.text, valid:!!cell.valid, accepted:!!cell.accepted,
      duplicate:false, dupSize:1, dupGroup:null, dupNames:[],
      manualSplit:!!cell.manualSplit,
      points:0, awarded:0,
      cancelled:!!(cancelledMap && cancelledMap[row.playerId+'|'+i]),
    })),
  }));
  PERU_CATEGORIES.forEach((cat,i)=>{
    const eligible=rows.filter(r=>r.cells[i].accepted && !r.cells[i].cancelled
      && r.cells[i].text.trim().length>=2);
    // Manual host-marked split group + fuzzy duplicate groups.
    const groups={};
    peruSplitGroups(eligible,i).forEach((members,k)=>{ groups[k]=members; });
    let groupNo=0;
    for(const root of Object.keys(groups)){
      const members=groups[root], n=members.length;
      const pts=n===1?10:Math.max(1,Math.round(10/n));
      if(n>1) groupNo++;
      for(const r of members){
        const cell=r.cells[i];
        cell.duplicate=n>1; cell.dupSize=n;
        cell.dupNames=n>1?members.map(m=>m.name):[];
        cell.dupGroup=n>1?groupNo:null;
        cell.points=pts; cell.awarded=pts;
      }
    }
  });
  const points={};
  for(const row of rows){
    row.total=row.cells.reduce((sum,c)=>sum+c.awarded,0);
    points[row.playerId]=row.total;
  }
  return {letter:review.letter||p.letter, rows, points};
}
function peruResults(room){
  const p=normalizePeru(room);
  if(room.phase!=='peru-review') return;
  p.reveal=peruBuildReveal(room,null);
  for(const row of p.reveal.rows)
    p.scores[row.playerId]=(p.scores[row.playerId]||0)+row.total;
  room.phase='peru-reveal'; room.deadline=null;
  const dupCount=p.reveal.rows.reduce((n,r)=>n+r.cells.filter(c=>c.duplicate).length,0);
  room.commentary=dupCount?'Same answer vannu makkale! 😂 Point split cheythu!':'Results itha! Aarkku ettavum point? 🎉';
  room.lastActivity=Date.now();
}
// Real-time autosave (NEBIN): type cheyyumbo thanne oro field-um
// server-il save aavum, submit venda. Timer theernnaalum host
// review-ilekku poyaalum latest typed answers thanne review-il varum
// (peruBuildReview p.answers-il ninnu aanu edukunnathu).
// Timer/host review thudangiya shesham varunna late autosave/submit:
// blank cells mathram fill cheyyum, host already check cheytha
// cells maattilla. Last-second type / pazhaya page submit blank
// aavilla (NEBIN: randu players blank vannu).
function peruLateFill(room, player, arr){
  const p=normalizePeru(room);
  if(room.phase!=='peru-review' || !p.review || !Array.isArray(arr)) return;
  const row=p.review.rows.find(r=>r.playerId===player.id);
  if(!row) return;
  const cur=PERU_CATEGORIES.map((cat,i)=>{
    const old=Array.isArray(p.answers[player.id])?p.answers[player.id][i]:'';
    return String(old==null?'':old).trim().slice(0,40);
  });
  let changed=false;
  PERU_CATEGORIES.forEach((cat,i)=>{
    const text=String(arr[i]==null?'':arr[i]).trim().slice(0,40);
    const cell=row.cells[i];
    if(text && cell && !cell.text.trim()){
      cell.text=text; cell.valid=peruValidAnswer(text,p.letter);
      cell.ai=peruAiVerdict(text,p.letter,cat.key);
      cell.accepted=cell.ai.accepted;
      cur[i]=text; changed=true;
    }
  });
  if(changed){
    p.answers[player.id]=cur;
    peruAnnotateReview(p.review);
    room.lastActivity=Date.now();
  }
}
function peruDraft(room, player, body){
  const p=normalizePeru(room);
  if(!body || typeof body!=='object') return;
  if(room.phase==='peru-review'){
    if(body.round!=null && +body.round!==p.round) return;
    if(body.letter && body.letter!==p.letter) return;
    if(Array.isArray(body.answers)) peruLateFill(room,player,body.answers);
    else if(Number.isInteger(body.cat)){
      const arr=[]; arr[body.cat]=body.value; peruLateFill(room,player,arr);
    }
    return;
  }
  if(room.phase!=='peru-play') return;
  // Debounced send pazhaya round-inte aanel puthiya round overwrite
  // cheyyaruthu: round/letter mismatch ignore.
  if(body.round!=null && +body.round!==p.round) return;
  if(body.letter && body.letter!==p.letter) return;
  const cur=PERU_CATEGORIES.map((cat,i)=>{
    const old=Array.isArray(p.answers[player.id])?p.answers[player.id][i]:'';
    return String(old==null?'':old).trim().slice(0,40);
  });
  // Blank overwrite illa: pazhaya page / vere tab blank autosave
  // cheythaal save aaya answers pokilla (NEBIN: player blank vannu).
  if(Array.isArray(body.answers)){
    body.answers.forEach((v,i)=>{
      const t=String(v==null?'':v).trim().slice(0,40);
      if(i<PERU_CATEGORIES.length && (t || !cur[i])) cur[i]=t;
    });
  } else if(Number.isInteger(body.cat) && body.cat>=0 && body.cat<PERU_CATEGORIES.length){
    const t=String(body.value==null?'':body.value).trim().slice(0,40);
    if(t || !cur[body.cat]) cur[body.cat]=t;
  } else return;
  p.answers[player.id]=cur;
  room.lastActivity=Date.now();
  // Draft submitted alla: auto-review illa, timer/host review mathram.
}
function peruSubmit(room, player, answers){
  const p=normalizePeru(room);
  if(room.phase==='peru-review'){ peruLateFill(room,player,answers); return; }
  if(room.phase!=='peru-play') return;
  const arr=Array.isArray(answers)?answers:[];
  const prev=Array.isArray(p.answers[player.id])?p.answers[player.id]:[];
  p.answers[player.id]=PERU_CATEGORIES.map((cat,i)=>{
    const t=String(arr[i]==null?'':arr[i]).trim().slice(0,40);
    return t || String(prev[i]==null?'':prev[i]).trim().slice(0,40);
  });
  p.submitted[player.id]=true;
  room.lastActivity=Date.now();
  if(room.players.length && room.players.every(pl=>p.submitted[pl.id])) peruStartReview(room);
}
// Host tap at results: cancel an answer's points or tap again to
// restore. Duplicate groups re-split among the remaining answers and
// scores adjust by the delta.
function peruCancel(room, playerId, catIndex){
  const p=normalizePeru(room);
  if(room.phase!=='peru-reveal' || !p.reveal) return;
  const row=p.reveal.rows.find(r=>r.playerId===playerId);
  if(!row || !Number.isInteger(catIndex) || !row.cells[catIndex]) return;
  if(!p.review) return; // legacy reveal without review: leave as-is
  const cell=row.cells[catIndex];
  if(!cell.points && !cell.cancelled) return;
  const cancelledMap={};
  for(const r of p.reveal.rows)
    r.cells.forEach((c,i)=>{ if(c.cancelled) cancelledMap[r.playerId+'|'+i]=true; });
  const key=playerId+'|'+catIndex;
  if(cancelledMap[key]) delete cancelledMap[key]; else cancelledMap[key]=true;
  const oldPoints=p.reveal.points||{};
  p.reveal=peruBuildReveal(room,cancelledMap);
  for(const r of p.reveal.rows)
    p.scores[r.playerId]=Math.max(0,(p.scores[r.playerId]||0)
      + (r.total-(oldPoints[r.playerId]||0)));
  room.commentary=cancelledMap[key]?'Answer cancel cheythu! 🚫 Point poyi!':'Answer thirichu koduthu! ✅';
  room.lastActivity=Date.now();
}
function peruNextRound(room){
  const p=normalizePeru(room);
  if(room.phase!=='peru-reveal') return;
  if(p.round>=p.rounds){
    room.phase='peru-finished'; room.deadline=null;
    room.commentary='Peru Sthalam Sadhanam kazhinju!';
    room.punishment=freshPunishment(room);
    room.punishmentOpen=true; room.punishmentReady=true;
  } else { p.round++; setupPeruRound(room); }
  room.lastActivity=Date.now();
}
function peruDeadline(room, now){
  if(room.phase!=='peru-play' || !room.deadline || now<room.deadline) return false;
  peruStartReview(room); return true;
}
function peruRemovePlayer(room, playerId){
  const p=normalizePeru(room);
  // Exited aalum results-il kananam: answers/review row kalayilla.
  // Roster-il peru nilkkum, submitted alla enkil blank cells.
  if(room.phase==='peru-play' && room.players.length
      && room.players.every(pl=>p.submitted[pl.id])) peruStartReview(room);
}
function publicPeru(room, viewer){
  const p=normalizePeru(room);
  const meId=viewer.playerId||null;
  const scoreList=rankedScoreList(peruRoster(room).map(pl=>({playerId:pl.id,name:pl.name,avatar:pl.avatar||null,score:p.scores[pl.id]||0})));
  const inGame=['peru-play','peru-review','peru-reveal','peru-finished','wink-finished','higher-finished'].includes(room.phase);
  return {
    label:'Peru Sthalam Sadhanam', categories:PERU_CATEGORIES,
    rounds:p.rounds, round:p.round||0, timerSec:p.timerSec,
    letter:inGame?p.letter:null,
    submittedIds:Object.keys(p.submitted).filter(id=>room.players.some(pl=>pl.id===id)),
    // Autosave progress mathram (answers alla): TV-yil aaru ethra
    // field type cheythu ennu kaanam, words leak aavilla.
    savedCounts:Object.fromEntries(room.players.map(pl=>[pl.id,
      (Array.isArray(p.answers[pl.id])?p.answers[pl.id]:[])
        .filter(v=>String(v||'').trim()).length])),
    savedIds:room.players
      .filter(pl=>(Array.isArray(p.answers[pl.id])?p.answers[pl.id]:[])
        .some(v=>String(v||'').trim()))
      .map(pl=>pl.id),
    mySavedCount:meId && Array.isArray(p.answers[meId])
      ?p.answers[meId].filter(v=>String(v||'').trim()).length:0,
    playerCount:room.players.length,
    // Own answers only, so a phone refresh restores them; others' stay
    // hidden until results. Review rows go to the host/TV only —
    // phones wait with their own answers, no scores leak early.
    myAnswers:meId && Array.isArray(p.answers[meId])?p.answers[meId]:null,
    mySubmitted:!!(meId && p.submitted[meId]),
    scores:scoreList,
    review:room.phase==='peru-review' && viewer.host?p.review:null,
    reveal:['peru-reveal','peru-finished','wink-finished','higher-finished'].includes(room.phase)?p.reveal:null,
    winners:room.phase==='peru-finished' && scoreList.length
      ?scoreList.filter(s=>s.score===scoreList[0].score):null,
  };
}

// ---- Kannu Chimmi Kollam (Wink Murder) ----
// One detective (known to all), one secret murderer among the rest.
// In real life the murderer winks at a victim; victim counts 3, dies
// dramatically, taps "Njan chathu" on their phone. Detective guesses
// the murderer (limited guesses); wrong guess = killing continues.
// Murderer wins when all innocents are dead or guesses run out.
// Detective + murderer rotate fairly across restarts (fewest counts).
function normalizeWink(room){
  if(!room.wink || typeof room.wink!=='object') room.wink={};
  const w=room.wink;
  if(!w.scores || typeof w.scores!=='object') w.scores={};
  if(!Array.isArray(w.deadIds)) w.deadIds=[];
  if(!Array.isArray(w.guessLog)) w.guessLog=[];
  if(!w.detectiveQueue || typeof w.detectiveQueue!=='object') w.detectiveQueue={queue:[],acted:[]};
  if(!w.murdererQueue || typeof w.murdererQueue!=='object') w.murdererQueue={queue:[],acted:[]};
  if(w.guessesLeft==null) w.guessesLeft=0;
  if(w.guessesTotal==null) w.guessesTotal=0;
  return w;
}
function winkAliveInnocents(room){
  const w=normalizeWink(room);
  return room.players.filter(p=>p.id!==w.detectiveId && p.id!==w.murdererId && !w.deadIds.includes(p.id));
}
function winkFinish(room, side){
  const w=normalizeWink(room);
  if(room.phase==='wink-finished') return;
  w.winnerSide=side;
  room.players.forEach(p=>{ if(w.scores[p.id]==null) w.scores[p.id]=0; });
  if(side==='detective'){
    w.scores[w.detectiveId]=(w.scores[w.detectiveId]||0)+10;
    winkAliveInnocents(room).forEach(p=>w.scores[p.id]=(w.scores[p.id]||0)+3);
    const det=room.players.find(p=>p.id===w.detectiveId);
    room.commentary='🕵️ Detective '+(det?det.name:'')+' kollakaaranne pidichu! 🎉';
  } else {
    w.scores[w.murdererId]=(w.scores[w.murdererId]||0)+10;
    const mur=room.players.find(p=>p.id===w.murdererId);
    room.commentary='👁️ Kollakaaran '+(mur?mur.name:'')+' jayichu! Aarkkum pidikkan pattiyilla 😱';
  }
  room.phase='wink-finished'; room.deadline=null;
  room.punishment=freshPunishment(room);
  room.punishmentOpen=true; room.punishmentReady=true;
  room.lastActivity=Date.now();
}
function startWink(room){
  const w=normalizeWink(room);
  if(room.players.length<5) return 'Minimum 5 kalikkar venam Kannu Chimmi Kollam-inu!';
  const ids=room.players.map(p=>p.id);
  const detPick=fairPick(w.detectiveQueue, ids, 1);
  w.detectiveQueue=detPick.state; w.detectiveId=detPick.picked[0];
  const murPick=fairPick(w.murdererQueue, ids.filter(id=>id!==w.detectiveId), 1);
  w.murdererQueue=murPick.state; w.murdererId=murPick.picked[0];
  w.deadIds=[]; w.guessLog=[]; w.winnerSide=null; w.scores={};
  room.players.forEach(p=>w.scores[p.id]=0);
  w.guessesTotal=Math.max(2, Math.floor(room.players.length/3));
  w.guessesLeft=w.guessesTotal;
  room.winner=null; room.punishment=null; room.punishmentOpen=false; room.punishmentReady=false;
  room.phase='wink-play'; room.deadline=null;
  const det=room.players.find(p=>p.id===w.detectiveId);
  room.commentary='👁️ Kannu Chimmi Kollam! Detective '+(det?det.name:'')+' 🕵️ Kollakaaran aaraannu aarkkum ariyilla... kannu chimmi kollu!';
  room.lastActivity=Date.now();
  return null;
}
function winkDie(room, player){
  const w=normalizeWink(room);
  if(room.phase!=='wink-play') return;
  if(player.id===w.detectiveId || player.id===w.murdererId) return;
  if(w.deadIds.includes(player.id)) return;
  w.deadIds.push(player.id);
  room.commentary='😵 '+player.name+' chathu! Kollakaaran kannu chimmi... Detective, aaraannu guess cheyyu!';
  room.lastActivity=Date.now();
  if(!winkAliveInnocents(room).length) winkFinish(room,'murderer');
}
function winkGuess(room, player, targetId){
  const w=normalizeWink(room);
  if(room.phase!=='wink-play' || player.id!==w.detectiveId) return;
  const target=room.players.find(p=>p.id===targetId);
  if(!target || target.id===w.detectiveId || w.deadIds.includes(target.id)) return;
  if(w.guessLog.some(g=>g.targetId===target.id)) return;
  const correct=target.id===w.murdererId;
  w.guessLog.push({targetId:target.id, name:target.name, correct});
  room.lastActivity=Date.now();
  if(correct){ winkFinish(room,'detective'); return; }
  w.guessesLeft=Math.max(0,(w.guessesLeft||0)-1);
  room.commentary='❌ '+target.name+' alla kollakaaran! '+(w.guessesLeft>0
    ? 'Baakki '+w.guessesLeft+' guess. Kollam thudarum... 👁️'
    : 'Guess theernnu!');
  if(w.guessesLeft<=0) winkFinish(room,'murderer');
}
function winkRemovePlayer(room, playerId){
  const w=normalizeWink(room);
  fairQueueRemove(w.detectiveQueue, playerId);
  fairQueueRemove(w.murdererQueue, playerId);
  w.deadIds=w.deadIds.filter(id=>id!==playerId);
  if(room.phase!=='wink-play') return;
  if(playerId===w.murdererId) winkFinish(room,'detective');
  else if(playerId===w.detectiveId) winkFinish(room,'murderer');
  else if(!winkAliveInnocents(room).length) winkFinish(room,'murderer');
}
function publicWink(room, viewer){
  const w=normalizeWink(room);
  const meId=viewer.playerId||null;
  const scoreList=rankedScoreList(room.players.map(pl=>({playerId:pl.id,name:pl.name,avatar:pl.avatar||null,score:w.scores[pl.id]||0})));
  const finished=room.phase==='wink-finished';
  let myRole=null;
  if(meId && room.phase==='wink-play' || meId && finished){
    if(meId===w.detectiveId) myRole='detective';
    else if(meId===w.murdererId) myRole='murderer';
    else if(w.deadIds.includes(meId)) myRole='dead';
    else myRole='innocent';
  }
  return {
    label:'Kannu Chimmi Kollam',
    detectiveId:w.detectiveId||null,
    // Murderer secret: own phone only during play; revealed at finish.
    murdererId:finished?(w.murdererId||null):null,
    myRole,
    deadIds:[...w.deadIds],
    aliveCount:room.players.filter(p=>!w.deadIds.includes(p.id)).length,
    guessesLeft:w.guessesLeft||0, guessesTotal:w.guessesTotal||0,
    guessLog:w.guessLog.map(g=>({targetId:g.targetId,name:g.name,correct:!!g.correct})),
    winnerSide:finished?w.winnerSide:null,
    scores:scoreList,
    winners:finished && scoreList.length
      ?scoreList.filter(s=>s.score===scoreList[0].score):null,
  };
}

// ---- Kooduthal Aano Kuravaano? (Higher or Lower) ----
// Current card on TV+phones. Current player guesses Higher/Lower for
// the next card. Correct +2, turn passes to next alive player.
// Wrong OR equal = lose 1 of 3 lives. Ace high (beats King).
// Lose all 3 lives = out. Last alive wins +10. Turn rotation is
// equal-chance (everyone in order, starter rotates across restarts).
const HIGHER_TURN_SEC=15;
const HIGHER_RANKS=[2,3,4,5,6,7,8,9,10,11,12,13,14];
const HIGHER_SUITS=['♠️','♥️','♦️','♣️'];
function higherCardLabel(card){
  const names={11:'J',12:'Q',13:'K',14:'A'};
  return (names[card.rank]||String(card.rank))+card.suit;
}
function higherDeck(){
  const deck=[];
  for(const suit of HIGHER_SUITS) for(const rank of HIGHER_RANKS) deck.push({rank,suit});
  return impShuffle(deck);
}
function normalizeHigher(room){
  if(!room.higher || typeof room.higher!=='object') room.higher={};
  const h=room.higher;
  if(!h.scores || typeof h.scores!=='object') h.scores={};
  if(!h.lives || typeof h.lives!=='object') h.lives={};
  if(!Array.isArray(h.outIds)) h.outIds=[];
  if(!Array.isArray(h.deck)) h.deck=[];
  if(!h.startQueue || typeof h.startQueue!=='object') h.startQueue={queue:[],acted:[]};
  return h;
}
function higherAlive(room){
  const h=normalizeHigher(room);
  return room.players.filter(p=>!h.outIds.includes(p.id) && (h.lives[p.id]==null || h.lives[p.id]>0));
}
function higherDraw(room){
  const h=normalizeHigher(room);
  if(!h.deck.length) h.deck=higherDeck();
  return h.deck.pop();
}
function higherNextTurn(room, fromId){
  const alive=higherAlive(room);
  if(!alive.length){ return null; }
  const ids=room.players.map(p=>p.id);
  const start=ids.indexOf(fromId);
  for(let i=1;i<=ids.length;i++){
    const cand=room.players[(start+i)%ids.length];
    if(alive.some(p=>p.id===cand.id)) return cand.id;
  }
  return alive[0].id;
}
function higherSetDeadline(room){
  room.deadline=Date.now()+HIGHER_TURN_SEC*1000;
}
function higherFinish(room, winnerId){
  const h=normalizeHigher(room);
  if(room.phase==='higher-finished') return;
  h.winnerId=winnerId||null;
  room.players.forEach(p=>{ if(h.scores[p.id]==null) h.scores[p.id]=0; });
  if(winnerId) h.scores[winnerId]=(h.scores[winnerId]||0)+10;
  const win=room.players.find(p=>p.id===winnerId);
  room.commentary=win?('🃏 '+win.name+' jayichu! Last alive champion! 🏆'):'🃏 Game kazhinju!';
  room.phase='higher-finished'; room.deadline=null;
  room.punishment=freshPunishment(room);
  room.punishmentOpen=true; room.punishmentReady=true;
  room.lastActivity=Date.now();
}
function startHigher(room){
  const h=normalizeHigher(room);
  if(room.players.length<3) return 'Minimum 3 kalikkar venam Kooduthal Aano Kuravaano-inu!';
  const pickRes=fairPick(h.startQueue, room.players.map(p=>p.id), 1);
  h.startQueue=pickRes.state; h.turnId=pickRes.picked[0];
  h.scores={}; h.lives={}; h.outIds=[]; h.winnerId=null; h.lastResult=null;
  room.players.forEach(p=>{ h.scores[p.id]=0; h.lives[p.id]=3; });
  h.deck=higherDeck();
  h.current=higherDraw(room);
  room.winner=null; room.punishment=null; room.punishmentOpen=false; room.punishmentReady=false;
  room.phase='higher-play'; higherSetDeadline(room);
  const turn=room.players.find(p=>p.id===h.turnId);
  room.commentary='🃏 Kooduthal Aano Kuravaano? Card '+higherCardLabel(h.current)+' — '+(turn?turn.name:'')+', adutha card kooduthal aano kuravaano? '+HIGHER_TURN_SEC+' second mathram!';
  room.lastActivity=Date.now();
  return null;
}
function higherGuess(room, player, choice){
  const h=normalizeHigher(room);
  if(room.phase!=='higher-play' || player.id!==h.turnId) return;
  if(!['higher','lower'].includes(choice)) return;
  const prev=h.current;
  const next=higherDraw(room);
  const correct=(choice==='higher' && next.rank>prev.rank)
    || (choice==='lower' && next.rank<prev.rank);
  h.lastResult={playerId:player.id, name:player.name, choice,
    prevLabel:higherCardLabel(prev), nextLabel:higherCardLabel(next), correct,
    equal:next.rank===prev.rank};
  h.current=next;
  room.lastActivity=Date.now();
  if(correct){
    h.scores[player.id]=(h.scores[player.id]||0)+2;
    room.commentary='✅ '+player.name+' correct! '+higherCardLabel(prev)+' → '+higherCardLabel(next)+' (+2 point)';
  } else {
    h.lives[player.id]=Math.max(0,(h.lives[player.id]==null?3:h.lives[player.id])-1);
    if(h.lives[player.id]<=0 && !h.outIds.includes(player.id)) h.outIds.push(player.id);
    room.commentary=(next.rank===prev.rank?'😱 Same card! ':'❌ Thappi! ')
      +higherCardLabel(prev)+' → '+higherCardLabel(next)+' — '+player.name
      +(h.lives[player.id]<=0?' out aayi! 😵':'-inu '+h.lives[player.id]+' life baakki ❤️');
  }
  const alive=higherAlive(room);
  if(alive.length<=1){ higherFinish(room, alive.length?alive[0].id:null); return; }
  h.turnId=higherNextTurn(room, player.id);
  higherSetDeadline(room);
  const turn=room.players.find(p=>p.id===h.turnId);
  if(turn) room.commentary+=' · Ippo '+turn.name+'-inte turn, '+HIGHER_TURN_SEC+' second!';
}
function higherTimeout(room){
  const h=normalizeHigher(room);
  if(room.phase!=='higher-play') return;
  const player=room.players.find(p=>p.id===h.turnId);
  if(!player){ room.deadline=null; return; }
  h.lastResult={playerId:player.id, name:player.name, choice:null,
    prevLabel:higherCardLabel(h.current), nextLabel:higherCardLabel(h.current),
    correct:false, equal:false, timeout:true};
  h.lives[player.id]=Math.max(0,(h.lives[player.id]==null?3:h.lives[player.id])-1);
  if(h.lives[player.id]<=0 && !h.outIds.includes(player.id)) h.outIds.push(player.id);
  room.lastActivity=Date.now();
  room.commentary='⏰ Samayam kazhinju! '+player.name
    +(h.lives[player.id]<=0?' out aayi! 😵':'-inu '+h.lives[player.id]+' life baakki ❤️');
  const alive=higherAlive(room);
  if(alive.length<=1){ higherFinish(room, alive.length?alive[0].id:null); return; }
  h.turnId=higherNextTurn(room, player.id);
  higherSetDeadline(room);
  const turn=room.players.find(p=>p.id===h.turnId);
  if(turn) room.commentary+=' · Ippo '+turn.name+'-inte turn, '+HIGHER_TURN_SEC+' second!';
}
function higherDeadline(room, now){
  if(room.phase!=='higher-play' || !room.deadline || now<room.deadline) return false;
  higherTimeout(room);
  return true;
}
function higherRemovePlayer(room, playerId){
  const h=normalizeHigher(room);
  fairQueueRemove(h.startQueue, playerId);
  if(room.phase!=='higher-play') return;
  if(!h.outIds.includes(playerId)) h.outIds.push(playerId);
  h.lives[playerId]=0;
  const alive=higherAlive(room);
  if(alive.length<=1){ higherFinish(room, alive.length?alive[0].id:null); return; }
  if(h.turnId===playerId){ h.turnId=higherNextTurn(room, playerId); higherSetDeadline(room); }
}
function publicHigher(room, viewer){
  const h=normalizeHigher(room);
  const scoreList=rankedScoreList(room.players.map(pl=>({playerId:pl.id,name:pl.name,avatar:pl.avatar||null,score:h.scores[pl.id]||0})));
  const finished=room.phase==='higher-finished';
  return {
    label:'Kooduthal Aano Kuravaano?',
    current:h.current?{rank:h.current.rank,suit:h.current.suit,label:higherCardLabel(h.current)}:null,
    turnId:h.turnId||null,
    timerSec:HIGHER_TURN_SEC,
    lives:Object.fromEntries(room.players.map(pl=>[pl.id, h.lives[pl.id]==null?3:h.lives[pl.id]])),
    outIds:[...h.outIds],
    deckLeft:h.deck.length,
    lastResult:h.lastResult||null,
    winnerId:finished?(h.winnerId||null):null,
    scores:scoreList,
    winners:finished && scoreList.length
      ?scoreList.filter(s=>s.score===scoreList[0].score):null,
  };
}

// ---- Theliyikkadaa Theliyikku: bid how many you can name, then prove it ----
// Category prompt (Malayali + GK). Players bid in turn order: raise
// the bid, or challenge ("Theliyikkadaa theliyikku!") the current bidder. Highest
// bidder lists that many items on their phone in 30 sec (no repeats,
// fuzzy). Host/others accept or reject each item in review. Success:
// bidder +bid points. Fail: challenger +5, bidder -3. Starter rotates
// fairly every round (equal chance). Rounds setting 5/10.
function normalizeProve(room){
  if(!room.prove || typeof room.prove!=='object') room.prove={};
  const p=room.prove;
  if(![5,10].includes(p.rounds)) p.rounds=5;
  if(!p.scores || typeof p.scores!=='object') p.scores={};
  if(!Array.isArray(p.deck)) p.deck=[];
  if(!Array.isArray(p.items)) p.items=[];
  if(!p.startQueue || typeof p.startQueue!=='object') p.startQueue={queue:[],acted:[]};
  if(!Number.isInteger(p.round) || p.round<0) p.round=0;
  if(!Number.isInteger(p.bid) || p.bid<0) p.bid=0;
  if(!p.bids || typeof p.bids!=='object') p.bids={};
  return p;
}
function proveDrawCategory(room){
  const p=normalizeProve(room);
  p.deck=p.deck.filter(i=>Number.isInteger(i) && i>=0 && i<PROVE_CATEGORIES.length);
  if(!p.deck.length){
    p.deck=impShuffle(PROVE_CATEGORIES.map((_,i)=>i));
    if(p.categoryIndex!=null && p.deck[p.deck.length-1]===p.categoryIndex && p.deck.length>1){
      const t=p.deck[0]; p.deck[0]=p.deck[p.deck.length-1]; p.deck[p.deck.length-1]=t;
    }
  }
  p.categoryIndex=p.deck.pop();
  return PROVE_CATEGORIES[p.categoryIndex];
}
function proveNextTurnId(room, fromId){
  const ids=room.players.map(x=>x.id);
  if(!ids.length) return null;
  const start=ids.indexOf(fromId);
  return ids[((start<0?0:start)+1)%ids.length];
}
function proveSetupRound(room){
  const p=normalizeProve(room);
  const pickRes=fairPick(p.startQueue, room.players.map(x=>x.id), 1);
  p.startQueue=pickRes.state;
  p.starterId=pickRes.picked[0]||null;
  p.turnId=p.starterId;
  p.bid=0; p.bidderId=null; p.challengerId=null; p.items=[]; p.bids={};
  p.category=proveDrawCategory(room);
  room.phase='prove-bid'; room.deadline=null;
  const starter=room.players.find(x=>x.id===p.starterId);
  room.commentary='💪 Theliyikkadaa Theliyikku Category: '+p.category+'. '
    +(starter?starter.name:'')+', ethra ennam parayam? Bid cheyyu!';
  room.lastActivity=Date.now();
}
function startProve(room){
  const p=normalizeProve(room);
  if(room.players.length<3) return 'Minimum 3 kalikkar venam Theliyikkadaa Theliyikku-inu!';
  p.scores={}; room.players.forEach(x=>p.scores[x.id]=0);
  p.round=1; p.lastResult=null;
  room.winner=null; room.punishment=null; room.punishmentOpen=false; room.punishmentReady=false;
  proveSetupRound(room);
  return null;
}
function proveBid(room, player, count){
  const p=normalizeProve(room);
  if(room.phase!=='prove-bid' || !player || player.id!==p.turnId) return;
  const n=Math.floor(Number(count));
  // No default opening bid: first bidder freely chooses 0-25.
  // After that, a raise must be any higher number up to 25.
  if(!Number.isInteger(n) || n<0 || n>25) return;
  if(p.bidderId && n<=p.bid) return;
  p.bid=n; p.bidderId=player.id; p.bids[player.id]=n;
  p.turnId=proveNextTurnId(room, player.id);
  const next=room.players.find(x=>x.id===p.turnId);
  room.commentary='💪 '+player.name+' bid: '+n+'! '+(next?next.name:'')
    +', kooduthal bid cheyyamo, allenkil Theliyikkadaa Theliyikku ennu challenge cheyyamo?';
  room.lastActivity=Date.now();
}
function proveChallenge(room, player, targetId){
  const p=normalizeProve(room);
  // Any player can challenge any chosen bidder from their phone at
  // any time during bidding — no waiting for their turn / game end.
  // Chosen bidder immediately proves their own bid.
  if(room.phase!=='prove-bid' || !player) return;
  const target=targetId||p.bidderId;
  if(!target || target===player.id) return;
  if(!room.players.some(x=>x.id===target)) return;
  const targetBid=Number.isInteger(p.bids[target])?p.bids[target]:(target===p.bidderId?p.bid:null);
  if(targetBid==null || targetBid<0) return;
  p.bidderId=target; p.bid=targetBid;
  p.challengerId=player.id;
  p.items=[];
  room.phase='prove-list';
  room.deadline=Date.now()+30000;
  const bidder=room.players.find(x=>x.id===p.bidderId);
  room.commentary='💪 '+player.name+' challenge cheythu! '+(bidder?bidder.name:'')
    +', '+p.bid+' ennam 30 second-il phone-il list cheyyu!';
  room.lastActivity=Date.now();
}
function proveAdd(room, player, rawItem){
  const p=normalizeProve(room);
  if(room.phase!=='prove-list' || !player || player.id!==p.bidderId) return;
  const item=String(rawItem==null?'':rawItem).trim().slice(0,60);
  if(!item) return;
  if(p.items.length>=p.bid+5) return;
  // No repeats (fuzzy Manglish matching, same as Peru duplicates).
  if(p.items.some(x=>peruFuzzyDuplicate(x.text, item))) return;
  p.items.push({text:item, accepted:true});
  room.lastActivity=Date.now();
}
function proveToReview(room){
  const p=normalizeProve(room);
  if(room.phase!=='prove-list') return;
  room.phase='prove-review'; room.deadline=null;
  const bidder=room.players.find(x=>x.id===p.bidderId);
  room.commentary='🧐 '+(bidder?bidder.name:'')+' list cheythu: '+p.items.length
    +' ennam, bid '+p.bid+'. Host / mattullavar each item accept/reject cheyyu!';
  room.lastActivity=Date.now();
}
function proveDone(room, player){
  const p=normalizeProve(room);
  if(room.phase!=='prove-list' || !player || player.id!==p.bidderId) return;
  proveToReview(room);
}
function proveToggle(room, player, index, isHost){
  const p=normalizeProve(room);
  if(room.phase!=='prove-review') return;
  if(!isHost && (!player || player.id===p.bidderId)) return;
  const i=Math.floor(Number(index));
  if(!Number.isInteger(i) || i<0 || i>=p.items.length) return;
  p.items[i].accepted=!p.items[i].accepted;
  room.lastActivity=Date.now();
}
function proveFinish(room){
  const p=normalizeProve(room);
  room.phase='prove-finished'; room.deadline=null;
  room.commentary='💪 Theliyikkadaa Theliyikku kazhinju! Final scoreboard!';
  room.punishment=freshPunishment(room);
  room.punishmentOpen=true; room.punishmentReady=true;
  room.lastActivity=Date.now();
}
function proveResults(room){
  const p=normalizeProve(room);
  if(room.phase!=='prove-review') return;
  const accepted=p.items.filter(x=>x.accepted).length;
  const success=accepted>=p.bid;
  const bidder=room.players.find(x=>x.id===p.bidderId);
  const challenger=room.players.find(x=>x.id===p.challengerId);
  if(success){
    if(bidder) p.scores[bidder.id]=(p.scores[bidder.id]||0)+p.bid;
  } else {
    if(challenger) p.scores[challenger.id]=(p.scores[challenger.id]||0)+5;
    if(bidder) p.scores[bidder.id]=(p.scores[bidder.id]||0)-3;
  }
  p.lastResult={category:p.category, bid:p.bid, accepted,
    bidderId:p.bidderId, bidderName:bidder?bidder.name:null,
    challengerId:p.challengerId, challengerName:challenger?challenger.name:null,
    success,
    label:success
      ?('✅ Prove cheythu! '+(bidder?bidder.name:'')+' +'+p.bid+' point!')
      :('😱 Prove cheyyan pattiyilla! '+(challenger?challenger.name:'')+' +5, '
        +(bidder?bidder.name:'')+' -3!')};
  room.commentary=p.lastResult.label;
  room.lastActivity=Date.now();
  if(p.round>=p.rounds || room.players.length<3){ proveFinish(room); return; }
  p.round++;
  proveSetupRound(room);
  room.commentary=p.lastResult.label+' '+room.commentary;
}
function proveDeadline(room, now){
  if(room.phase!=='prove-list' || !room.deadline || now<room.deadline) return false;
  proveToReview(room);
  return true;
}
function proveRemovePlayer(room, playerId){
  const p=normalizeProve(room);
  fairQueueRemove(p.startQueue, playerId);
  if(!['prove-bid','prove-list','prove-review'].includes(room.phase)) return;
  if(room.players.length<2){ proveFinish(room); return; }
  if(room.phase==='prove-bid'){
    delete p.bids[playerId];
    if(p.bidderId===playerId){ p.bid=0; p.bidderId=null; }
    if(p.turnId===playerId) p.turnId=proveNextTurnId(room, playerId);
    if(p.turnId===p.bidderId && p.bidderId) p.turnId=proveNextTurnId(room, p.bidderId);
  } else if(p.bidderId===playerId){
    // Bidder left mid-list/review: fail, challenger gets +5.
    proveToReview(room);
    p.items=[];
    proveResults(room);
  }
}
function publicProve(room, viewer){
  const p=normalizeProve(room);
  const scoreList=rankedScoreList(room.players.map(pl=>({playerId:pl.id,name:pl.name,avatar:pl.avatar||null,score:p.scores[pl.id]||0})));
  const finished=room.phase==='prove-finished';
  return {
    label:'Theliyikkadaa Theliyikku',
    category:['prove-bid','prove-list','prove-review'].includes(room.phase)?(p.category||null):null,
    round:p.round||0, rounds:p.rounds,
    bid:p.bid||0, bidderId:p.bidderId||null, challengerId:p.challengerId||null,
    turnId:p.turnId||null, starterId:p.starterId||null, bids:p.bids||{},
    items:(p.items||[]).map(x=>({text:x.text, accepted:!!x.accepted})),
    acceptedCount:(p.items||[]).filter(x=>x.accepted).length,
    lastResult:p.lastResult||null,
    scores:scoreList,
    winners:finished && scoreList.length
      ?scoreList.filter(s=>s.score===scoreList[0].score):null,
  };
}

// ---- Nna Thaan Enthelum Cheyy: explain / act / draw / hum ----
// 2 teams, min 4. Each turn the actor's phone shows a secret word
// (Malayali + GK easy pool) and a mode: Para (explain, word itself
// parayaathe), Kaanikku (act, samsaaram illa), Varaykku (draw on phone
// canvas, TV-yil live kaanam), Moolu (hum the song, lyrics illa).
// 60 sec, team guesses aloud, host/actor marks correct +10 team,
// pass -2, skip 0. Actor rotates equally within each team; teams
// alternate turns. Turns-per-team setting 5/10.
const PARA_MODES={
  para:{label:'Para', icon:'🗣️', hint:'Word parayaathe explain cheyyu!'},
  kaanikku:{label:'Kaanikku', icon:'🎭', hint:'Samsaaram illa, abhinayichu kaanikku!'},
  varaykku:{label:'Varaykku', icon:'🎨', hint:'Phone-il varaykku, TV-yil ellavarum kaanum!'},
  moolu:{label:'Moolu', icon:'🎵', hint:'Paattu moolu, lyrics parayaathe!'},
};
function normalizePara(room){
  if(!room.para || typeof room.para!=='object') room.para={};
  const p=room.para;
  if(![5,10].includes(p.turnsPerTeam)) p.turnsPerTeam=5;
  if(!Array.isArray(p.teamScores) || p.teamScores.length!==2) p.teamScores=[0,0];
  if(!Array.isArray(p.teamOf)) p.teamOf=[];
  if(!Array.isArray(p.deck)) p.deck=[];
  if(!Array.isArray(p.strokes)) p.strokes=[];
  if(!Array.isArray(p.actorQueues) || p.actorQueues.length!==2)
    p.actorQueues=[{queue:[],acted:[]},{queue:[],acted:[]}];
  if(!Number.isInteger(p.turnIndex) || p.turnIndex<0) p.turnIndex=0;
  return p;
}
function paraTeamIds(room, team){
  const p=normalizePara(room);
  return room.players.filter(pl=>{
    const t=p.teamOf.find(x=>x.playerId===pl.id);
    return t && t.team===team;
  }).map(pl=>pl.id);
}
function paraDrawWord(room){
  const p=normalizePara(room);
  p.deck=p.deck.filter(i=>Number.isInteger(i) && i>=0 && i<PARA_WORDS.length);
  if(!p.deck.length){
    p.deck=impShuffle(PARA_WORDS.map((_,i)=>i));
    if(p.wordIndex!=null && p.deck[p.deck.length-1]===p.wordIndex && p.deck.length>1){
      const t=p.deck[0]; p.deck[0]=p.deck[p.deck.length-1]; p.deck[p.deck.length-1]=t;
    }
  }
  p.wordIndex=p.deck.pop();
  return PARA_WORDS[p.wordIndex];
}
function paraSetupTurn(room){
  const p=normalizePara(room);
  const team=p.turnIndex%2;
  p.currentTeam=team;
  const ids=paraTeamIds(room, team);
  const pickRes=fairPick(p.actorQueues[team], ids, 1);
  p.actorQueues[team]=pickRes.state;
  p.actorId=pickRes.picked[0]||ids[0]||null;
  let entry=paraDrawWord(room);
  p.mode=entry && entry[1]==='hum' ? 'moolu'
    : ['para','kaanikku','varaykku'][Math.floor(Math.random()*3)];
  if(p.mode==='varaykku' && entry && entry[1]==='nodraw'){
    // Varaykku: simple drawable word mathram (place/film/person venda).
    const easy=PARA_WORDS.filter(w=>!w[1]);
    entry=easy[Math.floor(Math.random()*easy.length)]||entry;
  }
  p.word=entry?entry[0]:null;
  p.strokes=[];
  p.lastWord=null;
  room.phase='para-ready'; room.deadline=null;
  const actor=room.players.find(x=>x.id===p.actorId);
  const m=PARA_MODES[p.mode];
  room.commentary=m.icon+' '+m.label+'! '+(actor?actor.name:'')
    +'-inte turn (Team '+(team+1)+'). Ready aayaal phone-il start amarthu!';
  room.lastActivity=Date.now();
}
function startPara(room){
  const p=normalizePara(room);
  if(room.players.length<4) return 'Minimum 4 kalikkar venam Nna Thaan Enthelum Cheyy-inu!';
  // Balanced 2 teams: shuffled alternate assignment.
  const shuffled=impShuffle(room.players.map(x=>x.id));
  p.teamOf=shuffled.map((id,i)=>({playerId:id, team:i%2}));
  room.players.forEach(pl=>{
    const t=p.teamOf.find(x=>x.playerId===pl.id);
    if(t) pl.team=t.team;
  });
  p.teamScores=[0,0];
  p.turnIndex=0; p.lastResult=null; p.winnerTeam=null;
  p.actorQueues=[{queue:[],acted:[]},{queue:[],acted:[]}];
  room.winner=null; room.punishment=null; room.punishmentOpen=false; room.punishmentReady=false;
  paraSetupTurn(room);
  return null;
}
function paraBegin(room, player){
  const p=normalizePara(room);
  if(room.phase!=='para-ready' || !player || player.id!==p.actorId) return;
  room.phase='para-play';
  room.deadline=Date.now()+60000;
  const m=PARA_MODES[p.mode];
  room.commentary=m.icon+' '+m.label+' thudangi! 60 second, team guess cheyyu!';
  room.lastActivity=Date.now();
}
function paraFinish(room){
  const p=normalizePara(room);
  room.phase='para-finished'; room.deadline=null;
  p.winnerTeam=p.teamScores[0]===p.teamScores[1]?null:(p.teamScores[0]>p.teamScores[1]?0:1);
  room.commentary=p.winnerTeam==null
    ?'🎭 Nna Thaan Enthelum Cheyy kazhinju! Randu team-um tie!'
    :('🎭 Team '+(p.winnerTeam+1)+' jayichu! Nna Thaan Enthelum Cheyy champions! 🏆');
  room.punishment=freshPunishment(room);
  room.punishmentOpen=true; room.punishmentReady=true;
  room.lastActivity=Date.now();
}
function paraResolve(room, outcome){
  const p=normalizePara(room);
  if(!['para-ready','para-play'].includes(room.phase)) return;
  const team=p.currentTeam||0;
  const actor=room.players.find(x=>x.id===p.actorId);
  if(outcome==='correct') p.teamScores[team]+=10;
  else if(outcome==='pass') p.teamScores[team]-=2;
  p.lastResult={word:p.word, mode:p.mode, team, outcome,
    actorId:p.actorId, actorName:actor?actor.name:null,
    label:outcome==='correct'?('✅ Correct! Team '+(team+1)+' +10 point!')
      :outcome==='pass'?('⏭️ Pass! Team '+(team+1)+' -2 point!')
      :outcome==='timeout'?'⏰ Samayam kazhinju!'
      :'⏩ Skip cheythu!'};
  p.lastWord=p.word; const doneWord=p.word;
  room.lastActivity=Date.now();
  p.turnIndex++;
  if(p.turnIndex>=p.turnsPerTeam*2 || paraTeamIds(room,0).length<1 || paraTeamIds(room,1).length<1){
    paraFinish(room);
    room.commentary=p.lastResult.label+' Word: '+doneWord+'. '+room.commentary;
    return;
  }
  paraSetupTurn(room);
  room.commentary=p.lastResult.label+' Word: '+doneWord+'. '+room.commentary;
}
function paraMark(room, player, outcome, isHost){
  const p=normalizePara(room);
  if(!isHost && (!player || player.id!==p.actorId)) return;
  if(outcome==='correct' && room.phase!=='para-play') return;
  paraResolve(room, outcome);
}
function paraDraw(room, player, rawStrokes, clear){
  const p=normalizePara(room);
  if(room.phase!=='para-play' || p.mode!=='varaykku') return;
  if(!player || player.id!==p.actorId) return;
  const clean=whSanitizeStrokes(rawStrokes);
  // Stale/empty send drawing blank aakkanda; Clear button mathram clear cheyyum.
  if(!clean.length && (p.strokes||[]).length && !clear) return;
  p.strokes=clean;
  room.lastActivity=Date.now();
}
function paraDeadline(room, now){
  if(room.phase!=='para-play' || !room.deadline || now<room.deadline) return false;
  paraResolve(room, 'timeout');
  return true;
}
function paraRemovePlayer(room, playerId){
  const p=normalizePara(room);
  p.actorQueues.forEach(q=>fairQueueRemove(q, playerId));
  if(!['para-ready','para-play'].includes(room.phase)) return;
  if(paraTeamIds(room,0).length<1 || paraTeamIds(room,1).length<1){ paraFinish(room); return; }
  if(p.actorId===playerId) paraResolve(room, 'skip');
}
function publicPara(room, viewer){
  const p=normalizePara(room);
  const meId=viewer.playerId||null;
  const isActor=!!(meId && meId===p.actorId);
  const finished=room.phase==='para-finished';
  return {
    label:'Nna Thaan Enthelum Cheyy',
    mode:p.mode||null,
    modeLabel:p.mode?PARA_MODES[p.mode].label:null,
    modeIcon:p.mode?PARA_MODES[p.mode].icon:null,
    modeHint:p.mode?PARA_MODES[p.mode].hint:null,
    // Secret word ONLY on the actor's phone, never TV/host/others.
    myWord:isActor && ['para-ready','para-play'].includes(room.phase) ? p.word : null,
    actorId:p.actorId||null,
    currentTeam:p.currentTeam==null?null:p.currentTeam,
    turnIndex:p.turnIndex||0,
    totalTurns:(p.turnsPerTeam||5)*2,
    turnsPerTeam:p.turnsPerTeam,
    teamScores:[...(p.teamScores||[0,0])],
    teamOf:(p.teamOf||[]).map(x=>({playerId:x.playerId, team:x.team})),
    strokes:p.mode==='varaykku' && room.phase==='para-play' ? (p.strokes||[]) : [],
    lastResult:p.lastResult||null,
    winnerTeam:finished?(p.winnerTeam==null?null:p.winnerTeam):null,
  };
}


// ---- Tournament: knockout bracket, 1v1 best-of-3 quick challenges ----
// Min 4. Seeding shuffled (equal chance); byes when players are not a
// power of 2 (bye players wait in the next round). Each match is
// best-of-3 challenges (first to 2 points) rotating through: Dialogue
// speed MCQ, Kooduthal/Kuravu card, Peru letter,
// Prove list count, Para/Kaanikku host-judged. Both match players
// answer on phones; faster correct/valid wins the point, tie = replay
// with a fresh challenge. Loser is out and spectates. Champion gets
// trophy screen; punishment = first-out / lowest. Scores persist
// across the whole tournament (+2 challenge point, +10 match win,
// +20 champion).
const TOURNEY_TYPES=['dialogue','higher','peru','prove','para'];
const TOURNEY_LABELS={
  dialogue:'💬 Dialogue Master',
  higher:'🃏 Kooduthal Aano Kuravaano?', peru:'🔤 Peru Sthalam Sadhanam',
  prove:'💪 Theliyikkadaa Theliyikku', para:'🎭 Nna Thaan Enthelum Cheyy',
};
const TOURNEY_SEC={dialogue:15, higher:10, peru:20, prove:25, para:45};
function normalizeTourney(room){
  if(!room.tourney || typeof room.tourney!=='object') room.tourney={};
  const t=room.tourney;
  if(!t.scores || typeof t.scores!=='object') t.scores={};
  if(!Array.isArray(t.rounds)) t.rounds=[];
  if(!Array.isArray(t.eliminated)) t.eliminated=[];
  if(!Array.isArray(t.typeDeck)) t.typeDeck=[];
  t.typeDeck=t.typeDeck.filter(type=>TOURNEY_TYPES.includes(type));
  if(!t.used || typeof t.used!=='object') t.used={};
  delete t.used.wrong;
  if(t.lastResult && !TOURNEY_TYPES.includes(t.lastResult.type)) t.lastResult=null;
  // Legacy room mid-challenge in removed type: fresh challenge, same match.
  if(room.phase==='tourney-match' && t.challenge && !TOURNEY_TYPES.includes(t.challenge.type)){
    t.challenge=null; tourneyNewChallenge(room);
  }
  return t;
}
function tourneyRoundName(roundIndex, totalRounds){
  const remaining=(totalRounds||1)-(roundIndex||0);
  if(remaining<=1) return 'Final';
  if(remaining===2) return 'Semi Final';
  if(remaining===3) return 'Quarter Final';
  return 'Round of '+Math.pow(2,remaining);
}
function tourneyMatch(t){
  if(t.roundIndex==null || t.matchIndex==null) return null;
  const round=t.rounds[t.roundIndex];
  return round?round[t.matchIndex]||null:null;
}
function startTourney(room){
  const t=normalizeTourney(room);
  if(room.players.length<4) return 'Minimum 4 kalikkar venam Tournament-inu!';
  const ids=impShuffle(room.players.map(p=>p.id));
  let size=4; while(size<ids.length) size*=2;
  const byes=size-ids.length;
  const byeIds=ids.slice(0,byes), playIds=ids.slice(byes);
  const first=[];
  for(let i=0;i<playIds.length;i+=2)
    first.push({aId:playIds[i], bId:playIds[i+1]||null, winnerId:null,
      scoreA:0, scoreB:0, bye:false});
  t.rounds=[first];
  // Next round slots: bye players + first-round winners, paired in order.
  let slots=byeIds.length+first.length;
  while(slots>1){
    const round=[];
    for(let i=0;i<slots;i+=2)
      round.push({aId:null, bId:null, winnerId:null, scoreA:0, scoreB:0, bye:false});
    t.rounds.push(round);
    slots=round.length;
  }
  // Seat bye players into round 2 (or final if only one round follows).
  if(byes && t.rounds[1]){
    byeIds.forEach((id,i)=>{
      const m=t.rounds[1][i%t.rounds[1].length];
      if(!m.aId) m.aId=id; else m.bId=id;
      m.bye=true;
    });
  }
  t.scores={}; room.players.forEach(p=>t.scores[p.id]=0);
  t.eliminated=[]; t.championId=null; t.punishmentIds=[];
  t.roundIndex=0; t.matchIndex=0; t.challenge=null; t.lastResult=null;
  t.typeDeck=impShuffle([...TOURNEY_TYPES]);
  room.winner=null; room.punishment=null;
  room.punishmentOpen=false; room.punishmentReady=false;
  room.phase='tourney-bracket'; room.deadline=null;
  room.commentary='🏆 Tournament bracket ready! '+tourneyRoundName(0,t.rounds.length)
    +' thudangam — host match start cheyyu!';
  room.lastActivity=Date.now();
  return null;
}
function tourneyDrawIndex(t, key, len){
  if(!Array.isArray(t.used[key])) t.used[key]=[];
  t.used[key]=t.used[key].filter(i=>Number.isInteger(i)&&i>=0&&i<len);
  if(t.used[key].length>=len) t.used[key]=[];
  let idx;
  do{ idx=Math.floor(Math.random()*len); }while(t.used[key].includes(idx));
  t.used[key].push(idx);
  return idx;
}
function tourneyNewChallenge(room){
  const t=normalizeTourney(room);
  const m=tourneyMatch(t);
  if(!m) return;
  if(!t.typeDeck.length) t.typeDeck=impShuffle([...TOURNEY_TYPES]);
  const type=t.typeDeck.pop();
  const c={type, answers:{}, startedAt:Date.now()};
  if(type==='dialogue'){
    const pool=MINI_DATA.dialogue||[];
    const q=pool[tourneyDrawIndex(t,'dialogue',pool.length)];
    // Shuffle options so the correct one is not always first.
    const opts=impShuffle(q.options.map((text,i)=>({text, ok:i===q.a})));
    c.prompt=q.q; c.options=opts.map(o=>o.text);
    c.correctIndex=opts.findIndex(o=>o.ok);
  } else if(type==='higher'){
    const deck=higherDeck();
    c.current=deck.pop(); c.next=deck.pop();
    if(c.next.rank===c.current.rank) c.next=deck.pop();
  } else if(type==='peru'){
    c.letter=PERU_LETTERS[Math.floor(Math.random()*PERU_LETTERS.length)];
    const cat=PERU_CATEGORIES[Math.floor(Math.random()*PERU_CATEGORIES.length)];
    c.category=cat.label; c.categoryIcon=cat.icon;
  } else if(type==='prove'){
    c.category=PROVE_CATEGORIES[tourneyDrawIndex(t,'prove',PROVE_CATEGORIES.length)];
  } else if(type==='para'){
    const words=PARA_WORDS.filter(w=>w[1]!=='hum');
    c.word=words[tourneyDrawIndex(t,'para',words.length)][0];
    c.mode=Math.random()<0.5?'para':'kaanikku';
  }
  t.challenge=c;
  room.phase='tourney-match';
  room.deadline=Date.now()+TOURNEY_SEC[type]*1000;
  const a=room.players.find(p=>p.id===m.aId), b=room.players.find(p=>p.id===m.bId);
  room.commentary=TOURNEY_LABELS[type]+'! '+(a?a.name:'')+' vs '+(b?b.name:'')
    +' · '+m.scoreA+'-'+m.scoreB+' · '+TOURNEY_SEC[type]+' second!';
  room.lastActivity=Date.now();
}
function tourneyStartMatch(room){
  const t=normalizeTourney(room);
  if(room.phase!=='tourney-bracket') return;
  const m=tourneyMatch(t);
  if(!m || !m.aId || !m.bId) return;
  t.lastResult=null;
  tourneyNewChallenge(room);
}
function tourneyValidAnswer(c, value){
  if(value==null) return false;
  if(c.type==='dialogue') return Number(value)===c.correctIndex;
  if(c.type==='higher')
    return (value==='higher' && c.next.rank>c.current.rank)
      || (value==='lower' && c.next.rank<c.current.rank);
  if(c.type==='peru'){
    const ans=String(value).trim();
    return ans.length>=2 && ans[0].toUpperCase()===c.letter;
  }
  if(c.type==='prove') return tourneyProveCount(value)>0;
  return false;
}
function tourneyProveCount(value){
  const items=String(value||'').split(/[,\n]/).map(s=>s.trim()).filter(Boolean);
  const uniq=[];
  for(const it of items)
    if(!uniq.some(u=>peruFuzzyDuplicate(u,it))) uniq.push(it);
  return uniq.length;
}
function tourneyResolve(room){
  const t=normalizeTourney(room);
  const m=tourneyMatch(t), c=t.challenge;
  if(!m || !c) return;
  const ids=[m.aId,m.bId];
  let winnerId=null, detail='';
  if(c.type==='para'){
    winnerId=ids.find(id=>c.answers[id])||null;
    detail=winnerId?'Host judge cheythu! 🎭':'Samayam kazhinju, aarum jayichilla!';
  } else if(c.type==='prove'){
    const counts=ids.map(id=>c.answers[id]?tourneyProveCount(c.answers[id].value):0);
    if(counts[0]!==counts[1]) winnerId=counts[0]>counts[1]?ids[0]:ids[1];
    detail='List count: '+counts[0]+' vs '+counts[1];
  } else {
    const valid=ids.map(id=>!!(c.answers[id] && tourneyValidAnswer(c, c.answers[id].value)));
    if(valid[0] && valid[1]){
      // Peru same word = tie, replay. Otherwise faster valid wins.
      if(c.type==='peru' && peruFuzzyDuplicate(
          String(c.answers[ids[0]].value), String(c.answers[ids[1]].value))){
        winnerId=null; detail='Ore word randu perum! 😂';
      } else {
        winnerId=c.answers[ids[0]].at<=c.answers[ids[1]].at?ids[0]:ids[1];
        detail='Vegam correct answer! ⚡';
      }
    } else if(valid[0]||valid[1]){
      winnerId=valid[0]?ids[0]:ids[1];
      detail='Correct / valid answer oraalkku mathram!';
    } else detail='Randu perum thappi! 😱';
  }
  if(c.type==='dialogue') detail+=' Movie: '+c.options[c.correctIndex];
  if(c.type==='higher') detail+=' Card: '+higherCardLabel(c.current)
    +' → '+higherCardLabel(c.next);
  if(c.type==='para') detail+=' Word: '+c.word;
  const win=room.players.find(p=>p.id===winnerId);
  if(winnerId){
    if(winnerId===m.aId) m.scoreA++; else m.scoreB++;
    t.scores[winnerId]=(t.scores[winnerId]||0)+2;
  }
  t.lastResult={type:c.type, winnerId, winnerName:win?win.name:null,
    label:winnerId?('🏆 '+win.name+' point eduthu! '+m.scoreA+'-'+m.scoreB)
      :'🤝 Tie! Veendum oru challenge!',
    detail,
    answers:ids.map(id=>({playerId:id,
      value:c.answers[id]?String(c.answers[id].value).slice(0,200):null}))};
  t.challenge=null;
  room.phase='tourney-point'; room.deadline=null;
  room.commentary=t.lastResult.label+' '+detail;
  room.lastActivity=Date.now();
}
function tourneyAnswer(room, player, value){
  const t=normalizeTourney(room);
  if(room.phase!=='tourney-match') return;
  const m=tourneyMatch(t), c=t.challenge;
  if(!m || !c || c.type==='para') return;
  if(player.id!==m.aId && player.id!==m.bId) return;
  if(c.answers[player.id]) return; // first answer locks
  c.answers[player.id]={value, at:Date.now()};
  room.lastActivity=Date.now();
  if(c.answers[m.aId] && c.answers[m.bId]) tourneyResolve(room);
}
function tourneyJudge(room, winnerId){
  const t=normalizeTourney(room);
  if(room.phase!=='tourney-match') return;
  const m=tourneyMatch(t), c=t.challenge;
  if(!m || !c || c.type!=='para') return;
  if(winnerId!==m.aId && winnerId!==m.bId) return;
  c.answers[winnerId]={value:'host-judged', at:Date.now()};
  tourneyResolve(room);
}
function tourneyFinishMatch(room){
  const t=normalizeTourney(room);
  const m=tourneyMatch(t);
  if(!m) return;
  const winnerId=m.scoreA>m.scoreB?m.aId:m.bId;
  const loserId=winnerId===m.aId?m.bId:m.aId;
  m.winnerId=winnerId;
  t.scores[winnerId]=(t.scores[winnerId]||0)+10;
  if(!t.eliminated.some(e=>e.playerId===loserId))
    t.eliminated.push({playerId:loserId, round:t.roundIndex});
  const win=room.players.find(p=>p.id===winnerId);
  const lose=room.players.find(p=>p.id===loserId);
  // Advance winner into the next round slot.
  const nextRound=t.rounds[t.roundIndex+1];
  if(nextRound){
    // Winners fill free slots in order (bye players already seated).
    outer: for(const nm of nextRound){
      if(!nm.aId){ nm.aId=winnerId; break outer; }
      if(!nm.bId){ nm.bId=winnerId; break outer; }
    }
  }
  room.commentary='🏆 '+(win?win.name:'')+' match jayichu '+m.scoreA+'-'+m.scoreB
    +'! '+(lose?lose.name:'')+' out 😵';
  room.lastActivity=Date.now();
  // Move to next unplayed match, skipping walkover/empty slots.
  for(;;){
    t.matchIndex++;
    if(t.matchIndex>=(t.rounds[t.roundIndex]||[]).length){
      t.roundIndex++; t.matchIndex=0;
      if(t.roundIndex>=t.rounds.length){ tourneyFinish(room, winnerId); return; }
    }
    const nm=tourneyMatch(t);
    if(nm && nm.aId && nm.bId && !nm.winnerId) break;
    if(nm && (nm.aId||nm.bId) && !nm.winnerId){
      // Only one player seated (opponent left): walkover advance.
      const wid=nm.aId||nm.bId;
      nm.winnerId=wid;
      const nr=t.rounds[t.roundIndex+1];
      if(nr) for(const x of nr){ if(!x.aId){x.aId=wid;break;} if(!x.bId){x.bId=wid;break;} }
      else { tourneyFinish(room, wid); return; }
    }
  }
  room.phase='tourney-bracket'; room.deadline=null;
  room.commentary+=' · Adutha match: '+tourneyRoundName(t.roundIndex,t.rounds.length)+'!';
}
function tourneyNext(room){
  const t=normalizeTourney(room);
  if(room.phase!=='tourney-point') return;
  const m=tourneyMatch(t);
  if(!m) return;
  if(m.scoreA>=2 || m.scoreB>=2){ tourneyFinishMatch(room); return; }
  tourneyNewChallenge(room);
}
function tourneyFinish(room, championId){
  const t=normalizeTourney(room);
  t.championId=championId||null;
  if(championId) t.scores[championId]=(t.scores[championId]||0)+20;
  // Punishment: earliest eliminated, then lowest score among them.
  const firstRound=Math.min(...t.eliminated.map(e=>e.round), 0);
  const firstOut=t.eliminated.filter(e=>e.round===firstRound)
    .map(e=>e.playerId).filter(id=>room.players.some(p=>p.id===id));
  const low=firstOut.length?Math.min(...firstOut.map(id=>t.scores[id]||0)):null;
  t.punishmentIds=firstOut.filter(id=>(t.scores[id]||0)===low);
  if(!t.punishmentIds.length && room.players.length){
    const allLow=Math.min(...room.players.map(p=>t.scores[p.id]||0));
    t.punishmentIds=room.players.filter(p=>(t.scores[p.id]||0)===allLow
      && p.id!==championId).map(p=>p.id);
  }
  const champ=room.players.find(p=>p.id===championId);
  room.phase='tourney-finished'; room.deadline=null;
  room.commentary=champ?('🏆 '+champ.name+' TOURNAMENT CHAMPION! 🎉')
    :'🏆 Tournament kazhinju!';
  room.punishment=freshPunishment(room);
  room.punishmentOpen=true; room.punishmentReady=true;
  room.lastActivity=Date.now();
}
function tourneyDeadline(room, now){
  if(room.phase!=='tourney-match' || !room.deadline || now<room.deadline) return false;
  tourneyResolve(room);
  return true;
}
function tourneyRemovePlayer(room, playerId){
  const t=normalizeTourney(room);
  if(!['tourney-bracket','tourney-match','tourney-point'].includes(room.phase)) return;
  if(!t.eliminated.some(e=>e.playerId===playerId))
    t.eliminated.push({playerId, round:t.roundIndex||0});
  const m=tourneyMatch(t);
  if(m && (m.aId===playerId || m.bId===playerId) && !m.winnerId){
    // Current match: opponent wins by walkover.
    const opp=m.aId===playerId?m.bId:m.aId;
    if(opp){
      if(opp===m.aId) m.scoreA=2; else m.scoreB=2;
      t.challenge=null;
      tourneyFinishMatch(room);
      return;
    }
  }
  // Future slots: clear the leaver so the opponent walkovers later.
  for(let r=t.roundIndex||0;r<t.rounds.length;r++)
    for(const mm of t.rounds[r]){
      if(mm.winnerId) continue;
      if(r===(t.roundIndex||0) && mm===m) continue;
      if(mm.aId===playerId) mm.aId=null;
      if(mm.bId===playerId) mm.bId=null;
    }
  if(room.players.length<1) tourneyFinish(room, null);
}
function publicTourney(room, viewer){
  const t=normalizeTourney(room);
  const meId=viewer.playerId||null;
  const m=tourneyMatch(t);
  const c=t.challenge;
  const inMatch=!!(m && meId && (meId===m.aId || meId===m.bId));
  const finished=room.phase==='tourney-finished';
  // Standings: champion first, then later elimination round, then score.
  const elimRound=id=>{ const e=t.eliminated.find(x=>x.playerId===id);
    return e?e.round:99; };
  const standings=room.players.map(pl=>({playerId:pl.id, name:pl.name,
      avatar:pl.avatar||null, score:t.scores[pl.id]||0,
      out:t.eliminated.some(e=>e.playerId===pl.id),
      champion:pl.id===t.championId}))
    .sort((x,y)=>(y.champion-x.champion)
      || (elimRound(y.playerId)-elimRound(x.playerId))
      || (y.score-x.score));
  let challenge=null;
  if(c && room.phase==='tourney-match'){
    challenge={type:c.type, label:TOURNEY_LABELS[c.type],
      prompt:c.prompt||null, options:c.options||null,
      category:c.category||null, categoryIcon:c.categoryIcon||null,
      letter:c.letter||null, mode:c.mode||null,
      card:c.current?{rank:c.current.rank, suit:c.current.suit,
        label:higherCardLabel(c.current)}:null,
      // Secret Para word ONLY on the two match players' phones.
      myWord:(c.type==='para' && inMatch)?c.word:null,
      answeredIds:Object.keys(c.answers||{}),
      myAnswered:!!(meId && c.answers && c.answers[meId])};
  }
  return {
    label:'Tournament',
    rounds:t.rounds.map((round,ri)=>({
      name:tourneyRoundName(ri,t.rounds.length),
      matches:round.map(mm=>({aId:mm.aId, bId:mm.bId, winnerId:mm.winnerId,
        scoreA:mm.scoreA, scoreB:mm.scoreB, bye:!!mm.bye})),
    })),
    roundIndex:t.roundIndex==null?null:t.roundIndex,
    matchIndex:t.matchIndex==null?null:t.matchIndex,
    currentMatch:m?{aId:m.aId, bId:m.bId, scoreA:m.scoreA, scoreB:m.scoreB}:null,
    challenge,
    lastResult:t.lastResult||null,
    eliminated:t.eliminated.map(e=>e.playerId),
    championId:finished?(t.championId||null):null,
    scores:rankedScoreList(room.players.map(pl=>({playerId:pl.id,
      name:pl.name, avatar:pl.avatar||null, score:t.scores[pl.id]||0}))),
    standings,
    winners:finished && t.championId
      ?standings.filter(s=>s.playerId===t.championId):null,
  };
}


// ---- Keeriyum Paambum: 1v1 duel + crowd betting (original Malayali) ----
// Min 4. Every round two duelists are picked by equal-chance rotation
// (fewest duels first) and a random mini-challenge type. Before the
// duel, every OTHER player bets chips on who wins (5 / 10 / all-in,
// balance starts at 100). Duel winner +15 chips, loser -5. Correct
// bettors win their wager, wrong bettors lose it and get a funny
// penalty task (no drinking). Leaderboard = chip balance; rounds
// 5/10; champion = most chips; punishment = lowest chips.
const DUEL_TYPES=['reflex','dialogue','higher','bluff','peru','prove','para'];
const DUEL_LABELS={
  reflex:'⚡ Reflex Tap Race', dialogue:'💬 Dialogue Master',
  higher:'🃏 Kooduthal Aano Kuravaano?',
  bluff:'🃏 Bluff Makkale', peru:'🔤 Peru Sthalam Sadhanam',
  prove:'💪 Theliyikkadaa Theliyikku', para:'🎭 Nna Thaan Enthelum Cheyy',
};
const DUEL_SEC={reflex:12, dialogue:15, higher:10, bluff:20,
  peru:20, prove:25, para:45};
const DUEL_BET_SEC=25;
const DUEL_PENALTIES=[
  '🕺 Jayichavarkku oru mass dance step kaanikkanam!',
  '🎤 Oru Malayalam dialogue hero style-il parayanam!',
  '☕ Ellavarkkum chaaya undakki kodukkanam!',
  '🐒 Jayichavan parayunna mrigathe anukarikkanam!',
  '📸 Funny mukham vechu selfie eduthu ellavareyum kaanikkanam!',
  '🗣️ Oru minute English-il mathram samsarikkanam!',
  '💪 15 squats cheyyanam — ellavarum ennanam!',
  '🍋 Naranga kashnam mukham maattathe kazhikkanam!',
  '👑 Jayichavare "Maha Rajavu" ennu vilichu salute cheyyanam!',
  '🎭 Oru famous scene abhinayikkanam — aarum chirikkan paadilla!',
  '🛺 Auto driver aayi horn adichu "Chetta, evidekka?" ennu chodikkkanam!',
  '🔤 English alphabet thirichu parayan shramikkanam!',
];
function normalizeDuel(room){
  if(!room.duel || typeof room.duel!=='object') room.duel={};
  const d=room.duel;
  if(![5,10].includes(d.roundsSetting)) d.roundsSetting=5;
  if(!d.balances || typeof d.balances!=='object') d.balances={};
  if(!d.counts || typeof d.counts!=='object') d.counts={};
  if(!d.bets || typeof d.bets!=='object') d.bets={};
  if(!Array.isArray(d.typeDeck)) d.typeDeck=[];
  if(!d.used || typeof d.used!=='object') d.used={};
  if(!Array.isArray(d.history)) d.history=[];
  if(d.round==null) d.round=0;
  d.typeDeck=d.typeDeck.filter(type=>DUEL_TYPES.includes(type));
  delete d.used.wrong;
  d.history=d.history.filter(h=>DUEL_TYPES.includes(h.type));
  if(d.lastResult && !DUEL_TYPES.includes(d.lastResult.type)) d.lastResult=null;
  // Legacy room in removed duel challenge: fresh challenge, back to betting.
  if(['duel-bet','duel-play'].includes(room.phase) && d.challenge
      && !DUEL_TYPES.includes(d.challenge.type)){
    d.challenge=null; duelNewChallenge(room);
    room.phase='duel-bet'; room.deadline=Date.now()+DUEL_BET_SEC*1000;
    room.commentary='⚔️ Puthiya challenge! Bet cheyyu makkale 🪙';
    room.lastActivity=Date.now();
  }
  return d;
}
function duelBalance(d,id){ return d.balances[id]==null?100:d.balances[id]; }
function duelDrawIndex(d,key,len){
  if(!Array.isArray(d.used[key])) d.used[key]=[];
  d.used[key]=d.used[key].filter(i=>Number.isInteger(i)&&i>=0&&i<len);
  if(d.used[key].length>=len) d.used[key]=[];
  let idx;
  do{ idx=Math.floor(Math.random()*len); }while(d.used[key].includes(idx));
  d.used[key].push(idx);
  return idx;
}
function duelNewChallenge(room){
  const d=normalizeDuel(room);
  if(!d.typeDeck.length) d.typeDeck=impShuffle([...DUEL_TYPES]);
  const type=d.typeDeck.pop();
  const c={type, answers:{}, startedAt:Date.now()};
  if(type==='dialogue'){
    const pool=MINI_DATA.dialogue||[];
    const q=pool[duelDrawIndex(d,'dialogue',pool.length)];
    const opts=impShuffle(q.options.map((text,i)=>({text,ok:i===q.a})));
    c.prompt=q.q; c.options=opts.map(o=>o.text);
    c.correctIndex=opts.findIndex(o=>o.ok);
  } else if(type==='higher'){
    const deck=higherDeck();
    c.current=deck.pop(); c.next=deck.pop();
    if(c.next.rank===c.current.rank) c.next=deck.pop();
  } else if(type==='peru'){
    c.letter=PERU_LETTERS[Math.floor(Math.random()*PERU_LETTERS.length)];
    const cat=PERU_CATEGORIES[Math.floor(Math.random()*PERU_CATEGORIES.length)];
    c.category=cat.label; c.categoryIcon=cat.icon;
  } else if(type==='prove'){
    c.category=PROVE_CATEGORIES[duelDrawIndex(d,'prove',PROVE_CATEGORIES.length)];
  } else if(type==='para'){
    const words=PARA_WORDS.filter(w=>w[1]!=='hum');
    c.word=words[duelDrawIndex(d,'para',words.length)][0];
    c.mode=Math.random()<0.5?'para':'kaanikku';
  } else if(type==='bluff'){
    c.blufferId=Math.random()<0.5?d.aId:d.bId;
    c.secret=1+Math.floor(Math.random()*10);
    c.claim=null; c.stage='claim';
  } else if(type==='reflex'){
    c.goAt=null; // set when the duel actually starts (after betting)
  }
  d.challenge=c;
  return c;
}
function duelNextRound(room){
  const d=normalizeDuel(room);
  d.round++;
  // Equal chance: fewest duels first, shuffled tie-break.
  const sorted=impShuffle(room.players.map(p=>p.id))
    .sort((x,y)=>(d.counts[x]||0)-(d.counts[y]||0));
  d.aId=sorted[0]; d.bId=sorted[1];
  d.counts[d.aId]=(d.counts[d.aId]||0)+1;
  d.counts[d.bId]=(d.counts[d.bId]||0)+1;
  d.bets={}; d.lastResult=null;
  // Bank loan: broke bettors get topped up so betting never stalls.
  const loans=[];
  for(const p of room.players)
    if(duelBalance(d,p.id)<5){ d.balances[p.id]=20; loans.push(p.name); }
  duelNewChallenge(room);
  room.phase='duel-bet';
  room.deadline=Date.now()+DUEL_BET_SEC*1000;
  const a=room.players.find(p=>p.id===d.aId), b=room.players.find(p=>p.id===d.bId);
  room.commentary='⚔️ Round '+d.round+'/'+d.roundsSetting+': '+(a?a.name:'')
    +' vs '+(b?b.name:'')+' — '+DUEL_LABELS[d.challenge.type]
    +'! Bet cheyyu makkale 🪙'
    +(loans.length?' ('+loans.join(', ')+'-inu bank loan 20 chips!)':'');
  room.lastActivity=Date.now();
}
function startDuel(room){
  const d=normalizeDuel(room);
  if(room.players.length<4) return 'Minimum 4 kalikkar venam Keeriyum Paambum-inu!';
  d.balances={}; d.counts={};
  room.players.forEach(p=>{ d.balances[p.id]=100; d.counts[p.id]=0; });
  d.round=0; d.history=[]; d.championId=null; d.punishmentIds=[];
  d.typeDeck=impShuffle([...DUEL_TYPES]);
  room.winner=null; room.punishment=null;
  room.punishmentOpen=false; room.punishmentReady=false;
  duelNextRound(room);
  return null;
}
function duelBettors(room){
  const d=normalizeDuel(room);
  return room.players.filter(p=>p.id!==d.aId && p.id!==d.bId);
}
function duelBet(room,player,targetId,amount){
  const d=normalizeDuel(room);
  if(room.phase!=='duel-bet') return;
  if(player.id===d.aId || player.id===d.bId) return; // duelists cannot bet
  if(targetId!==d.aId && targetId!==d.bId) return;
  const bal=duelBalance(d,player.id);
  let amt=amount==='all'?bal:Number(amount);
  if(![5,10].includes(amt) && amount!=='all') return;
  if(amt<=0 || amt>bal) return;
  d.bets[player.id]={targetId, amount:amt};
  room.lastActivity=Date.now();
  // Everyone bet -> duel starts immediately.
  if(duelBettors(room).every(p=>d.bets[p.id])) duelStartPlay(room);
}
function duelStartPlay(room){
  const d=normalizeDuel(room);
  if(room.phase!=='duel-bet') return;
  const c=d.challenge;
  if(c && c.type==='reflex') c.goAt=Date.now()+2000+Math.floor(Math.random()*3000);
  if(c) c.startedAt=Date.now();
  room.phase='duel-play';
  room.deadline=Date.now()+DUEL_SEC[c?c.type:'dialogue']*1000;
  const a=room.players.find(p=>p.id===d.aId), b=room.players.find(p=>p.id===d.bId);
  room.commentary='🐍 Keeriyum Paambum thudangi! '+(a?a.name:'')+' vs '+(b?b.name:'')
    +' — '+DUEL_LABELS[c.type]+'!';
  room.lastActivity=Date.now();
}
function duelResolve(room,winnerId,detail){
  const d=normalizeDuel(room);
  const c=d.challenge;
  const ids=[d.aId,d.bId];
  if(!winnerId){
    // Tie: bets stay, fresh challenge, same duelists.
    duelNewChallenge(room);
    const nc=d.challenge;
    if(nc.type==='reflex') nc.goAt=Date.now()+2000+Math.floor(Math.random()*3000);
    room.phase='duel-play';
    room.deadline=Date.now()+DUEL_SEC[nc.type]*1000;
    room.commentary='🤝 Tie! '+(detail||'')+' Veendum oru challenge — '
      +DUEL_LABELS[nc.type]+'! Bets angane thanne nilkkum 🪙';
    room.lastActivity=Date.now();
    return;
  }
  const loserId=winnerId===d.aId?d.bId:d.aId;
  d.balances[winnerId]=duelBalance(d,winnerId)+15;
  d.balances[loserId]=Math.max(0,duelBalance(d,loserId)-5);
  const betResults=[];
  for(const p of duelBettors(room)){
    const bet=d.bets[p.id];
    if(!bet) continue;
    const correct=bet.targetId===winnerId;
    const delta=correct?bet.amount:-bet.amount;
    d.balances[p.id]=Math.max(0,duelBalance(d,p.id)+delta);
    betResults.push({playerId:p.id, targetId:bet.targetId,
      amount:bet.amount, delta, correct,
      penalty:correct?null:pick(DUEL_PENALTIES)});
  }
  const win=room.players.find(p=>p.id===winnerId);
  const lose=room.players.find(p=>p.id===loserId);
  d.lastResult={type:c?c.type:null, winnerId, loserId,
    winnerName:win?win.name:null, loserName:lose?lose.name:null,
    label:'⚔️ '+(win?win.name:'')+' duel jayichu! +15 chips 🪙',
    detail:detail||'',
    answers:c?ids.map(id=>({playerId:id,
      value:c.answers&&c.answers[id]?String(c.answers[id].value).slice(0,200):null})):[],
    betResults,
    penaltyQueue:betResults.filter(r=>!r.correct)
      .map(r=>({playerId:r.playerId, penalty:r.penalty}))};
  d.history.push({round:d.round, aId:d.aId, bId:d.bId,
    type:c?c.type:null, winnerId});
  d.challenge=null;
  room.phase='duel-result'; room.deadline=null;
  room.commentary=d.lastResult.label+' '+(detail||'');
  room.lastActivity=Date.now();
}
function duelResolveAnswers(room){
  const d=normalizeDuel(room);
  const c=d.challenge;
  if(!c) return;
  const ids=[d.aId,d.bId];
  let winnerId=null, detail='';
  if(c.type==='para'){
    winnerId=ids.find(id=>c.answers[id])||null;
    detail=winnerId?'Host judge cheythu! 🎭':'Samayam kazhinju, host judge cheythilla!';
  } else if(c.type==='prove'){
    const counts=ids.map(id=>c.answers[id]?tourneyProveCount(c.answers[id].value):0);
    if(counts[0]!==counts[1]) winnerId=counts[0]>counts[1]?ids[0]:ids[1];
    detail='List count: '+counts[0]+' vs '+counts[1];
  } else if(c.type==='bluff'){
    detail='Secret number '+c.secret+', claim '+(c.claim==null?'—':c.claim);
  } else if(c.type==='reflex'){
    detail='Aarum tap cheythilla! 😴';
  } else {
    const valid=ids.map(id=>!!(c.answers[id]
      && tourneyValidAnswer(c,c.answers[id].value)));
    if(valid[0] && valid[1]){
      if(c.type==='peru' && peruFuzzyDuplicate(
          String(c.answers[ids[0]].value),String(c.answers[ids[1]].value))){
        winnerId=null; detail='Ore word randu perum! 😂';
      } else {
        winnerId=c.answers[ids[0]].at<=c.answers[ids[1]].at?ids[0]:ids[1];
        detail='Vegam correct answer! ⚡';
      }
    } else if(valid[0]||valid[1]){
      winnerId=valid[0]?ids[0]:ids[1];
      detail='Correct / valid answer oraalkku mathram!';
    } else detail='Randu perum thappi! 😱';
  }
  if(c.type==='dialogue') detail+=' Movie: '+c.options[c.correctIndex];
  if(c.type==='higher') detail+=' Card: '+higherCardLabel(c.current)
    +' → '+higherCardLabel(c.next);
  if(c.type==='para') detail+=' Word: '+c.word;
  duelResolve(room,winnerId,detail);
}
function duelAnswer(room,player,value){
  const d=normalizeDuel(room);
  if(room.phase!=='duel-play') return;
  const c=d.challenge;
  if(!c) return;
  if(player.id!==d.aId && player.id!==d.bId) return;
  const otherId=player.id===d.aId?d.bId:d.aId;
  if(c.type==='reflex'){
    if(value!=='tap' || c.answers[player.id]) return;
    c.answers[player.id]={value,at:Date.now()};
    if(Date.now()<(c.goAt||0))
      duelResolve(room,otherId,'False start! GO varum munpe tap cheythu 😱');
    else
      duelResolve(room,player.id,'⚡ Ettavum vegam tap!');
    return;
  }
  if(c.type==='bluff'){
    if(c.stage==='claim'){
      if(player.id!==c.blufferId) return;
      const claim=Number(value);
      if(!Number.isInteger(claim) || claim<1 || claim>10) return;
      c.claim=claim; c.stage='call';
      room.deadline=Date.now()+DUEL_SEC.bluff*1000;
      room.commentary='🃏 Claim vannu: "Ente number '+claim+' aanu!" '
        +'Bluff aano sheri aano?';
      room.lastActivity=Date.now();
    } else if(c.stage==='call'){
      if(player.id===c.blufferId) return;
      if(value!=='bluff' && value!=='truth') return;
      const isTruth=c.claim===c.secret;
      const callerRight=(value==='truth')===isTruth;
      duelResolve(room,callerRight?player.id:c.blufferId,
        'Secret number '+c.secret+', claim '+c.claim+' — '
        +(isTruth?'sheri aayirunnu!':'bluff aayirunnu! 🤥'));
    }
    return;
  }
  if(c.type==='para') return; // host judges
  if(c.answers[player.id]) return; // first answer locks
  c.answers[player.id]={value,at:Date.now()};
  room.lastActivity=Date.now();
  if(c.answers[d.aId] && c.answers[d.bId]) duelResolveAnswers(room);
}
function duelJudge(room,winnerId){
  const d=normalizeDuel(room);
  if(room.phase!=='duel-play') return;
  const c=d.challenge;
  if(!c || c.type!=='para') return;
  if(winnerId!==d.aId && winnerId!==d.bId) return;
  c.answers[winnerId]={value:'host-judged',at:Date.now()};
  duelResolveAnswers(room);
}
function duelNext(room){
  const d=normalizeDuel(room);
  if(room.phase!=='duel-result') return;
  if(d.round>=d.roundsSetting || room.players.length<4){ duelFinish(room); return; }
  duelNextRound(room);
}
function duelFinish(room){
  const d=normalizeDuel(room);
  const ranked=[...room.players]
    .sort((x,y)=>duelBalance(d,y.id)-duelBalance(d,x.id));
  const top=ranked.length?duelBalance(d,ranked[0].id):0;
  const champs=ranked.filter(p=>duelBalance(d,p.id)===top);
  d.championId=champs.length?champs[0].id:null;
  d.championIds=champs.map(p=>p.id);
  const low=ranked.length?Math.min(...ranked.map(p=>duelBalance(d,p.id))):0;
  d.punishmentIds=ranked.filter(p=>duelBalance(d,p.id)===low
    && !d.championIds.includes(p.id)).map(p=>p.id);
  if(!d.punishmentIds.length)
    d.punishmentIds=ranked.filter(p=>duelBalance(d,p.id)===low).map(p=>p.id);
  const champ=ranked[0];
  room.phase='duel-finished'; room.deadline=null;
  room.commentary=champ?('⚔️ '+champ.name+' DUEL CHAMPION! '+top+' chips 🪙🎉')
    :'🐍 Keeriyum Paambum kazhinju!';
  room.punishment=freshPunishment(room);
  room.punishmentOpen=true; room.punishmentReady=true;
  room.lastActivity=Date.now();
}
function duelDeadline(room,now){
  const d=normalizeDuel(room);
  if(!room.deadline || now<room.deadline) return false;
  if(room.phase==='duel-bet'){ duelStartPlay(room); return true; }
  if(room.phase!=='duel-play') return false;
  const c=d.challenge;
  if(c && c.type==='bluff' && c.stage==='claim'){
    // No claim in time: auto-claim the truth, opponent still calls.
    c.claim=c.secret; c.stage='call';
    room.deadline=Date.now()+DUEL_SEC.bluff*1000;
    room.commentary='🃏 Claim vannu: "Ente number '+c.claim+' aanu!" '
      +'Bluff aano sheri aano?';
    room.lastActivity=Date.now();
    return true;
  }
  if(c && c.type==='bluff' && c.stage==='call'){
    const callerId=c.blufferId===d.aId?d.bId:d.aId;
    const isTruth=c.claim===c.secret;
    duelResolve(room,isTruth?callerId:c.blufferId,
      'Samayam kazhinju, sheri aanennu vicharichu! Secret '+c.secret
      +', claim '+c.claim);
    return true;
  }
  duelResolveAnswers(room);
  return true;
}
function duelRemovePlayer(room,playerId){
  const d=normalizeDuel(room);
  if(!['duel-bet','duel-play','duel-result'].includes(room.phase)) return;
  delete d.bets[playerId];
  if((playerId===d.aId || playerId===d.bId)
      && ['duel-bet','duel-play'].includes(room.phase)){
    const opp=playerId===d.aId?d.bId:d.aId;
    if(opp && room.players.some(p=>p.id===opp)){
      duelResolve(room,opp,'Opponent kadannu poyi — walkover! 🚶');
      return;
    }
  }
  if(room.players.length<3 && room.phase!=='duel-result') duelFinish(room);
}
function publicDuel(room,viewer){
  const d=normalizeDuel(room);
  const meId=viewer.playerId||null;
  const c=d.challenge;
  const inDuel=!!(meId && (meId===d.aId || meId===d.bId));
  const finished=room.phase==='duel-finished';
  const split=[d.aId,d.bId].map(id=>{
    const bs=Object.values(d.bets).filter(b=>b.targetId===id);
    return {playerId:id, bettors:bs.length,
      chips:bs.reduce((s,b)=>s+b.amount,0)};
  });
  let challenge=null;
  if(c && ['duel-bet','duel-play'].includes(room.phase)){
    challenge={type:c.type, label:DUEL_LABELS[c.type],
      prompt:c.prompt||null, options:c.options||null,
      category:c.category||null, categoryIcon:c.categoryIcon||null,
      letter:c.letter||null, mode:c.mode||null,
      card:c.current?{rank:c.current.rank,suit:c.current.suit,
        label:higherCardLabel(c.current)}:null,
      // Secret Para word ONLY on the two duelists' phones.
      myWord:(c.type==='para' && inDuel)?c.word:null,
      // Bluff secret ONLY on the bluffer's phone; claim is public.
      blufferId:c.type==='bluff'?c.blufferId:null,
      mySecret:(c.type==='bluff' && meId===c.blufferId)?c.secret:null,
      claim:c.type==='bluff'?c.claim:null,
      stage:c.type==='bluff'?c.stage:null,
      go:c.type==='reflex' && room.phase==='duel-play'
        ? Date.now()>=(c.goAt||Infinity) : null,
      answeredIds:Object.keys(c.answers||{}),
      myAnswered:!!(meId && c.answers && c.answers[meId])};
  }
  return {
    label:'Keeriyum Paambum',
    roundsSetting:d.roundsSetting, round:d.round||0,
    aId:d.aId||null, bId:d.bId||null,
    counts:{...(d.counts||{})},
    balances:rankedScoreList(room.players.map(pl=>({playerId:pl.id,
      name:pl.name, avatar:pl.avatar||null,
      score:duelBalance(d,pl.id)}))),
    myBalance:meId?duelBalance(d,meId):null,
    myBet:meId && d.bets[meId]
      ? {targetId:d.bets[meId].targetId, amount:d.bets[meId].amount} : null,
    betSplit:split,
    betCount:Object.keys(d.bets).length,
    bettorCount:duelBettors(room).length,
    challenge,
    lastResult:d.lastResult||null,
    history:d.history||[],
    championId:finished?(d.championId||null):null,
    championIds:finished?(d.championIds||[]):[],
    winners:finished?(d.championIds||[]).map(id=>{
      const pl=room.players.find(p=>p.id===id);
      return pl?{playerId:id,name:pl.name,avatar:pl.avatar||null,
        score:duelBalance(d,id)}:null;}).filter(Boolean):null,
  };
}

// ---- Malayali Whispers: draw -> describe -> draw chain ----
// Every player owns a secret prompt chain. All chains run in parallel
// in synchronised steps: step 0 everyone draws their own prompt, step 1
// each drawing passes to a DIFFERENT player who describes/guesses it in
// text, step 2 that description passes to another player who draws it,
// and so on. Assignment is a rotation ((chain+step) % players), so a
// player never gets their own chain back and never the same chain two
// steps in a row. Final step is always a text guess, scored against the
// original prompt by a LOCAL semantic check (no external AI, free):
// synonym groups + Manglish transliteration folding + spelling edit
// distance + keyword coverage. NEBIN rule: ethelum onnu match aayaal
// point pass — at least ONE word/meaning match always earns points.
const WH_DRAW_SEC_DEFAULT = 60;
function normalizeWhispers(room){
  if(!room.whispers || typeof room.whispers!=='object') room.whispers={};
  const w=room.whispers;
  if(![45,60,90].includes(w.drawSec)) w.drawSec=WH_DRAW_SEC_DEFAULT;
  if(!w.scores || typeof w.scores!=='object') w.scores={};
  if(!Array.isArray(w.chains)) w.chains=[];
  if(!Array.isArray(w.order)) w.order=[];
  if(!Array.isArray(w.usedPrompts)) w.usedPrompts=[];
  if(!w.submissions || typeof w.submissions!=='object') w.submissions={};
  if(!w.drafts || typeof w.drafts!=='object') w.drafts={};
  if(w.step==null) w.step=0;
  if(w.totalSteps==null) w.totalSteps=0;
  if(w.revealChain==null) w.revealChain=0;
  if(w.revealStep==null) w.revealStep=0;
  return w;
}
function whStepType(step){ return step%2===0 ? 'draw' : 'describe'; }
function whAssigneeIndex(chainIdx, step, n){ return (chainIdx+step)%n; }
function whTotalSteps(n){
  // Even final step count so the last step is a text guess. Everyone
  // works every step; cap 8 steps for big groups (party pace).
  if(n>=8) return 8;
  return n%2===0 ? n : n-1;
}
// --- Local semantic similarity (free, no external AI) ---
const WH_SYNONYMS = [
  ['chaaya','chaya','tea','kattan','chayakkada','tea shop','teashop'],
  ['aana','elephant','aanakutti','kunj aana'],
  ['poocha','cat','pooncha','kitten'],
  ['naay','nay','dog','naykutti','patti'],
  ['kozhi','hen','chicken','kozhikunju'],
  ['aadu','goat','aadukutti'],
  ['meen','fish','meenu'],
  ['mazha','rain','mazhayil','peyunnu'],
  ['kuda','umbrella','kooda'],
  ['auto','rickshaw','autorickshaw','auto rickshaw'],
  ['bus','busil','bus stop'],
  ['kappal','ship','boat','vallam','vallam kali'],
  ['kadal','sea','beach','theeram'],
  ['veedu','veettil','house','home','veettamma'],
  ['school','skool','class','teacher','kuttikal','students'],
  ['kuttikal','kuttan','children','kids','kutti'],
  ['ammachi','grandma','grandmother','appoppan','grandpa'],
  ['chettan','chetta','brother','annan'],
  ['amma','mother','mom','veettamma'],
  ['hero','nayak','star'],
  ['villain','prathinayakan'],
  ['kallan','thief','kallanmaar'],
  ['police','policeman','policekaran'],
  ['paattu','song','paadunnu','singing','music'],
  ['dance','nritham','dance cheyyunnu','aadunnu'],
  ['chirikkunnu','laughing','chiri','chirichu'],
  ['shock','surprised','athbhutham','shock aayi','bayannu','scared','fear'],
  ['odunnu','running','odi','odikkunnu','driving'],
  ['kazhikkunnu','eating','kazhichu','food','bhakshanam'],
  ['kudikkunnu','drinking','kudichu'],
  ['urangunnu','sleeping','urangi','sleep'],
  ['nokkunnu','looking','watching','kaanunnu','kandu'],
  ['phone','smartphone','mobile','cellphone'],
  ['selfie','photo','picture','video'],
  ['sadhya','feast','onam sadhya','ila','banana leaf'],
  ['payasam','dessert','sweet'],
  ['pazham','banana','pazham pori'],
  ['chakka','jackfruit'],
  ['kinar','well','kinaril'],
  ['maram','tree','marathil'],
  ['queue','vari','line','kaathu nikkunnu','waiting'],
  ['ticket','ticket eduthu'],
  ['fridge','refrigerator'],
  ['ice cream','icecream','aiskrim'],
  ['popcorn','pop corn'],
  ['theatre','cinema','padam','movie','film'],
  ['stage','vedi'],
  ['football','goal','referee','whistle'],
  ['cricket','bat','ball'],
  ['gym','dumbbell','weight','exercise'],
  ['cycle','bicycle','bike','motorcycle'],
  ['helmet','helmat'],
  ['mundu','dhoti','mundukaran'],
  ['kathakali','vesham'],
  ['theyyam','thira'],
  ['pookkalam','pookkal','flowers','flower'],
  ['bucket','baakkat'],
  ['bag','sanchi','school bag'],
  ['glass','glaas'],
  ['curry','koottan','meen curry'],
  ['vellam','water','vellathil'],
  ['current','electricity','power','mombathi','candle'],
  ['cooker','pressure cooker','whistle'],
  ['blackboard','board','chalk'],
  ['market','chantha','kada','shop','store'],
  ['bank','bankil'],
  ['captain','driver','sarang'],
  ['trumpet','kombu','band'],
  ['dialogue','dialog','mass dialogue','parayunnu','saying','speaking'],
  ['entry','mass entry','varunnu','coming'],
  ['fans','aaradhakar','aalkkar','people','crowd','ellavarum'],
  ['steering','wheel'],
  ['gps','map','vazhi','route','direction'],
  ['charge','charging','plug'],
  ['pappadam','papad'],
  ['mutta','egg','muttayum'],
  ['straw','strow'],
  ['thumpikkai','trunk'],
  ['kannadi','mirror'],
  ['mukham','face'],
  ['kai','hand','kaiyil'],
  ['pinnil','behind','back'],
  ['mukalil','above','on top','top'],
  ['aduthu','near','beside','next to'],
  ['chuttum','around'],
  ['valikkunnu','pulling','thallunnu','pushing'],
  ['chaadunnu','jumping','jump','chadi'],
  ['veezhunnu','falling','fall','vazhuthi','slipping'],
  ['pidichu','holding','pidikkunnu','catching'],
  ['vaangunnu','buying','vaangi','bought'],
  ['vilkkunnu','selling'],
  ['undakkunnu','making','cooking','undakki'],
  ['thuzhayunnu','rowing','thuzhayan'],
  ['ozhukkunnu','floating'],
  ['neettunnu','stretching','reaching'],
  ['uyarthunnu','lifting','lift'],
  ['eriyunnu','throwing'],
  ['adikkunnu','hitting','beating','kai adikkunnu','clapping'],
  ['keri','entered','kerunnu','climbing','keriya'],
  ['ethunnu','reaching','arriving','ethi'],
  ['pokunnu','going','poyi','went'],
  ['varunnu','coming','vannu','came'],
  ['nikkunnu','standing','ninnu','stood'],
  ['irikkunnu','sitting','irunnu','sat'],
  ['kidannu','lying','kidakkunnu'],
  ['thudangunnu','starting'],
  ['kazhinju','finished','done','over'],
  ['mass','mass entry','style'],
  ['funny','comedy','comedian','thamaasha'],
  ['love','prem','romantic','heroine'],
  ['passenger','yaathrakkaran','traveller','traveler'],
  ['fritter','fritters','parippuvada','pazham pori','banana fritters'],
  ['pudding','payasam','dessert','sweet'],
  ['owner','seller','chettan','shopkeeper'],
  ['shocked','shock','surprised','bayannu'],
  ['papadum','papadums','pappadam','papad'],
  ['flower carpet','pookkalam','flowers'],
  ['race','malsaram','boat race','vallam kali'],
  ['peel','tholi','banana peel'],
  ['front','munpil','first'],
  ['candlelight','mombathi','candle'],
  ['stuck','ninnu poyi','stopped'],
  ['family','kudumbam','ellavarum'],
  ['boy','kuttan','kutti'],
  ['puppy','naykutti','dog'],
  ['fisherman','meen pidikkunnavan'],
  ['dancer','nritham','dance'],
  ['playing','kalikkunnu','kali'],
  ['indoors','veettil','house','inside'],
  ['leaf','ila','banana leaf'],
  ['grand entry','mass entry','entry'],
  ['drawing','varakkunnu','varaykku'],
  ['speaking','dialogue','parayunnu'],
  ['video call','video','call'],
  ['grandpa','appoppan','grandfather'],
  ['grandma','ammachi','grandmother'],
  ['charging','charge','plug'],
  ['frying','porikkunnu'],
  ['cooking','undakkunnu','making'],
  ['waiting','queue','kaathu nikkunnu'],
  // Easy-prompt vocabulary (NEBIN: prompts bayankara tough, simple aakku).
  ['kurang','kurangan','monkey'],['muyal','rabbit','bunny'],['tharavu','duck'],
  ['thavala','frog'],['aama','turtle','tortoise'],['paambu','snake'],
  ['simham','lion'],['puli','tiger'],['karadi','bear'],['penguin'],
  ['moonga','owl'],['kaaka','crow'],['poompatta','butterfly'],['urumbu','ant'],
  ['njandu','crab'],['octopus','neerali'],['sravu','shark'],['kuthira','horse'],
  ['panni','pig'],['sheep','chemariyadu'],['pashu','cow'],['chicken','kozhi','hen'],
  ['kunju','baby','kutti'],['penkutti','girl'],['woman','sthree','lady','pennu'],
  ['man','manushyan','aalu'],['pretham','ghost'],['skeleton','asthikoodam'],
  ['toilet','kakkoos'],['trousers','pants','pant'],['box','petti'],
  ['sooryan','sun'],['chandran','moon'],['sunglasses','cooling glass'],
  ['bone','ellu'],['hat','thoppi'],['crown','kireedam'],['carrot'],
  ['grass','pullu'],['honey','thenum'],['pizza'],['cake','kekku'],['kite','pattam'],
  ['balloon'],['juice'],['teeth','pallu'],['whistle','visil'],
  ['plant','chedi'],['tractor'],['car'],['sea','kadal'],['apple'],
  ['mango','manga'],['ball','panthu'],['book','pusthakam'],['flower','poovu','pookkal'],
  ['tree','maram'],['water','vellam'],['swimming','neentunnu','neenthal'],
  ['waving','kai veeshunnu'],['smiling','chirikkunnu','chiri'],
  ['walking','nadakkunnu','nadatham'],['reading','vayikkunnu','vayana'],
  ['brushing','thekkunnu'],['catching','pidichu','pidikkunnu'],
  ['watering','nanakkunnu'],['washing','kazhukunnu'],['blowing','oothunnu'],
  ['crying','karayunnu','karachil'],['angry','deshyam','koppam'],
  ['hungry','vishappu','vishakkunnu'],['flying','parakkunnu','parannu'],
  ['burning','kathunnu','thee'],['bathing','kulikkunnu','kulichu'],
  ['carrying','chumakkunnu','eduthu'],['riding','keri','savari'],
  ['laying','idunnu'],['watching','nokkunnu','kaanunnu'],
];
const WH_STOP = new Set(('oru the a an in on at to of and or is are was were with for '+
  'aanu aan aayi aayirunnu il yil um ne nte ente ninte avan aval avar ithu athu ee aa '+
  'cheyyunnu cheythu cheyyan und undu illa illaa ennu paranjhu paranju kondu vechu '+
  'mukalil thazhe pinnil munnil aduthu chuttum orumichu thanne mathram koodi pinne '+
  'appol ippol evide engane enthu aaru aaraanu').split(/\s+/));
function whFoldWord(w){
  let x=String(w||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'');
  x=x.replace(/[^a-z]/g,'');
  x=x.replace(/zh/g,'l').replace(/ph/g,'f').replace(/ck/g,'k')
     .replace(/aa+/g,'a').replace(/ee+/g,'i').replace(/oo+/g,'u')
     .replace(/ai/g,'ay').replace(/au/g,'av')
     .replace(/(.)\1+/g,'$1');
  // Common Manglish suffixes so chayakkadayil ~ chayakkada, veettil ~ veedu.
  x=x.replace(/(yil|il|ilekku|ile|inte|ine|odu|um|ne|kku|ku)$/,'');
  return x;
}
function whTokens(text){
  return String(text||'').toLowerCase().split(/[^a-zA-Z\u0D00-\u0D7F]+/)
    .map(whFoldWord).filter(t=>t.length>=3 && !WH_STOP.has(t));
}
const WH_SYN_MAP = (()=>{ const m={};
  WH_SYNONYMS.forEach((group,gi)=>{ group.forEach(term=>{
    whTokens(term).forEach(t=>{ (m[t]=m[t]||new Set()).add(gi); });
    const whole=whFoldWord(term.replace(/\s+/g,''));
    if(whole.length>=3){ (m[whole]=m[whole]||new Set()).add(gi); }
  }); });
  return m;
})();
function whEdit(a,b){
  const m=a.length,n=b.length;
  if(!m) return n; if(!n) return m;
  let prev=Array.from({length:n+1},(_,j)=>j);
  for(let i=1;i<=m;i++){ const cur=[i];
    for(let j=1;j<=n;j++) cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
    prev=cur; }
  return prev[n];
}
function whWordMatch(a,b){
  if(a===b) return 1;
  const ga=WH_SYN_MAP[a], gb=WH_SYN_MAP[b];
  if(ga&&gb){ for(const g of ga) if(gb.has(g)) return 0.92; }
  if(a.length>=4&&b.length>=4&&(a.startsWith(b)||b.startsWith(a))) return 0.85;
  const d=whEdit(a,b), mx=Math.max(a.length,b.length);
  if(mx>=4&&d<=1) return 0.85;
  if(mx>=6&&d<=2) return 0.7;
  if(mx>=8&&d<=3) return 0.55;
  return 0;
}
// Returns {score:0..1, matched:[keyword...], anyMatch:boolean}.
// anyMatch = at least one keyword/meaning matched (NEBIN point-pass rule).
function whSimilarity(promptText, keywords, guessText){
  const guessTokens=[...new Set(whTokens(guessText))];
  const keys=[...new Set([...(keywords||[]), ...whTokens(promptText)]
    .flatMap(k=>whTokens(k)))].filter(t=>t.length>=3);
  if(!guessTokens.length||!keys.length) return {score:0,matched:[],anyMatch:false};
  const matched=[]; let sum=0;
  for(const k of keys){
    let best=0;
    for(const g of guessTokens) best=Math.max(best,whWordMatch(k,g));
    if(best>=0.55){ matched.push(k); sum+=best; }
  }
  const coverage=sum/keys.length;
  // Precision: how much of the guess was on-topic (long random text
  // cannot farm full marks from one lucky word).
  let gSum=0;
  for(const g of guessTokens){
    let best=0;
    for(const k of keys) best=Math.max(best,whWordMatch(k,g));
    if(best>=0.55) gSum+=best;
  }
  const precision=gSum/guessTokens.length;
  const f1=(coverage+precision)>0 ? 2*coverage*precision/(coverage+precision) : 0;
  // Keyword-heavy prompts: coverage of the named keywords matters most.
  const kwKeys=[...new Set((keywords||[]).flatMap(k=>whTokens(k)))];
  let kwSum=0; const kwMatched=[];
  for(const k of kwKeys){
    let best=0;
    for(const g of guessTokens) best=Math.max(best,whWordMatch(k,g));
    if(best>=0.55){ kwMatched.push(k); kwSum+=best; }
  }
  const kwCoverage=kwKeys.length?kwSum/kwKeys.length:coverage;
  let score=Math.max(f1, 0.75*kwCoverage+0.25*precision);
  if(matched.length||kwMatched.length) score=Math.max(score,0.18); // one match = point pass
  return { score:Math.min(1,score),
    matched:[...new Set([...kwMatched,...matched])],
    anyMatch:matched.length>0||kwMatched.length>0 };
}
// Emoji stickers drawer can stamp (index stored in stroke.st).
const WH_STICKERS=['😂','❤️','⭐','🔥','👑','🍌','🐘','🐱','☕','🌴','🎉','💩'];
// Funny Manglish reveal comments (NEBIN fun factor): react to match %,
// blanks and chain progress; deterministic rotate, no back-to-back repeat.
const WH_FUNNY={
  blank:['Blank drawing! Artist urangi poyo? 😂','Canvas full white! Modern art aano? 🤣','Varaykkanda, imagination mathi ennu karuthiyo? 😄'],
  great:['Adipoli, almost correct! 🔥','Ithu thanne aanu uddeshichathu! 🎯','Chain kalangiyilla, super! 👏'],
  good:['Kurachu maari, ennalum pidichu! 😄','Half correct, half comedy! 😂','Sadhanam kayyilundu, kurachu miss aayi! 🤭'],
  low:['Ayyo ithu evide poyi! 😂','Prompt oru vazhi, guess vere vazhi! 🤣','Chain full kalangi maranju! 🙈'],
  zero:['Onnum match aayilla, full comedy! 😂','Ithu vere oru kadha aayi poyi! 🤣','AI polum confuse aayi! 🤖😄'],
  mid:['Aaha, kadha maarunnu! 👀','Ithu evide ethum ennu nokkaam! 😄','Chain kalangaan thudangi! 🤭','Adutha aal enthu cheyyum? 😂'],
};
function whFunnyComment(chain, revealStep, chainIndex){
  const steps=(chain&&chain.steps)||[];
  const shown=steps.slice(0,revealStep||0);
  const hasBlank=shown.some(x=>(x.type==='draw'&&!(x.strokes||[]).length)
    ||(x.type==='describe'&&!String(x.text||'').trim()));
  const scored=(revealStep||0)>=steps.length&&steps.length>0;
  let pool;
  if(hasBlank) pool=WH_FUNNY.blank;
  else if(scored){
    const sim=chain.similarity||0;
    pool=sim>=70?WH_FUNNY.great:sim>=35?WH_FUNNY.good:sim>0?WH_FUNNY.low:WH_FUNNY.zero;
  } else pool=WH_FUNNY.mid;
  const idx=Math.abs((chainIndex||0)+(revealStep||0))%pool.length;
  return pool[idx];
}
function whSanitizeStrokes(raw){
  if(!Array.isArray(raw)) return [];
  const out=[]; let totalPts=0;
  for(const s of raw.slice(0,120)){
    if(!s||!Array.isArray(s.pts)) continue;
    const pts=[];
    for(const pt of s.pts.slice(0,1200)){
      if(!Array.isArray(pt)||pt.length<2) continue;
      const x=Math.round(Number(pt[0])), y=Math.round(Number(pt[1]));
      if(!Number.isFinite(x)||!Number.isFinite(y)) continue;
      const cx=Math.max(0,Math.min(1000,x)), cy=Math.max(0,Math.min(1000,y));
      const last=pts[pts.length-1];
      if(last&&Math.abs(last[0]-cx)<4&&Math.abs(last[1]-cy)<4) continue;
      pts.push([cx,cy]);
      if(++totalPts>=8000) break;
    }
    if(pts.length&&'st' in s){
      if(Number.isInteger(s.st)&&s.st>=0&&s.st<WH_STICKERS.length)
        out.push({ st:s.st, pts:[pts[0]] }); // emoji sticker stamp
    } else if(pts.length){
      // Split on implausible jumps so a lift/second finger in old clients
      // never becomes a straight line joining separate drawing parts.
      const c=Number.isInteger(s.c)&&s.c>=0&&s.c<=11?s.c:0;
      const w=[2,4,6,8,10,16].includes(s.w)?s.w:6;
      let run=[pts[0]];
      for(let i=1;i<pts.length;i++){
        if(Math.hypot(pts[i][0]-run[run.length-1][0],
                      pts[i][1]-run[run.length-1][1])>180){
          if(out.length<120) out.push({c,w,pts:run});
          run=[];
        }
        run.push(pts[i]);
      }
      if(run.length&&out.length<120) out.push({c,w,pts:run});
    }
    if(totalPts>=8000) break;
  }
  return out;
}
function whStepSeconds(room, step){
  const w=normalizeWhispers(room);
  return whStepType(step)==='draw' ? w.drawSec : Math.max(30,Math.round(w.drawSec*0.75));
}
function whBeginStep(room){
  const w=normalizeWhispers(room);
  w.submissions={}; w.drafts={};
  room.phase='wh-play';
  room.deadline=Date.now()+whStepSeconds(room,w.step)*1000;
  const type=whStepType(w.step);
  room.commentary = type==='draw'
    ? (w.step===0 ? 'Malayali Whispers! Ninte secret prompt varaykku 🎨' : 'Description kitti! Athu varaykku 🎨')
    : 'Drawing kitti! Enthaannu describe / guess cheyyu 🤔';
  room.lastActivity=Date.now();
}
function startWhispers(room){
  const w=normalizeWhispers(room);
  if(room.players.length<4) return 'Minimum 4 kalikkar venam Malayali Whispers-inu!';
  const pool=(MINI_DATA.whispers||[]);
  if(pool.length<room.players.length) return 'Prompt pool kuravaanu!';
  let avail=pool.map((_,i)=>i).filter(i=>!w.usedPrompts.includes(i));
  if(avail.length<room.players.length){ w.usedPrompts=[]; avail=pool.map((_,i)=>i); }
  const chosen=impShuffle(avail).slice(0,room.players.length);
  w.usedPrompts.push(...chosen);
  w.order=impShuffle(room.players.map(p=>p.id));
  // Name/avatar snapshot: exited player reveal/scoreboard-il missing aavaruthu.
  w.names={}; room.players.forEach(p=>{ w.names[p.id]={name:p.name,avatar:p.avatar||null}; });
  w.scores={}; room.players.forEach(p=>w.scores[p.id]=0);
  w.step=0; w.totalSteps=whTotalSteps(room.players.length);
  w.revealChain=0; w.revealStep=0; w.finishedAt=null;
  w.chains=chosen.map((pi,ci)=>{
    const item=pool[pi];
    return { id:ci, ownerId:w.order[ci], prompt:item.p, keywords:item.k||[],
      steps:[], finalGuess:null, similarity:null, matched:[], anyMatch:false,
      guesserPoints:0, ownerPoints:0, guesserId:null,
      matchPoints:{}, matches:[] };
  });
  room.winner=null; room.punishment=null; room.punishmentOpen=false; room.punishmentReady=false;
  whBeginStep(room);
  return null;
}
function whChainInput(chain, step){
  // What the assignee of this step receives.
  if(step===0) return { kind:'prompt', text:chain.prompt };
  const prev=chain.steps[step-1];
  if(whStepType(step)==='describe')
    return { kind:'drawing', strokes:prev?prev.strokes||[]:[] };
  return { kind:'text', text:prev?prev.text||'':'' };
}
function whMyAssignment(room, playerId){
  const w=normalizeWhispers(room);
  if(room.phase!=='wh-play'||!playerId) return null;
  const n=w.order.length;
  if(!n) return null;
  const myIdx=w.order.indexOf(playerId);
  if(myIdx<0) return null;
  // Chain c is assigned to order[(c+step)%n]; solve for c.
  const chainIdx=((myIdx-w.step)%n+n)%n;
  const chain=w.chains[chainIdx];
  if(!chain) return null;
  return { chainIdx, chain, type:whStepType(w.step),
    input:whChainInput(chain,w.step),
    submitted:!!w.submissions[playerId] };
}
function whAdvanceStep(room){
  const w=normalizeWhispers(room);
  const n=w.order.length;
  // Commit every chain's step (blank fill for missing/deadline).
  w.chains.forEach((chain,ci)=>{
    const assigneeId=w.order[whAssigneeIndex(ci,w.step,n)];
    // Draft autosave fallback: disconnect/screen-off uses saved draft, not blank.
    const draft=w.drafts[assigneeId];
    const sub=w.submissions[assigneeId]
      || (draft&&draft.chainIdx===ci&&draft.step===w.step?draft:null);
    const type=whStepType(w.step);
    const snap=(w.names&&w.names[assigneeId])||{};
    if(type==='draw')
      chain.steps[w.step]={ type, playerId:assigneeId,
        name:snap.name||null, avatar:snap.avatar||null,
        strokes:sub&&sub.chainIdx===ci?sub.strokes||[]:[] };
    else
      chain.steps[w.step]={ type, playerId:assigneeId,
        name:snap.name||null, avatar:snap.avatar||null,
        text:sub&&sub.chainIdx===ci?String(sub.text||'').slice(0,240):'' };
  });
  w.step++;
  if(w.step>=w.totalSteps){ whFinishChains(room); return; }
  whBeginStep(room);
}
function whFinishChains(room){
  const w=normalizeWhispers(room);
  // Score: final guesser up to 20, chain owner up to 10, by similarity.
  // At least one word/meaning match => point pass (min 5 / min 2).
  for(const chain of w.chains){
    const last=chain.steps[chain.steps.length-1]||{};
    chain.finalGuess=last.text||'';
    chain.guesserId=last.playerId||null;
    const sim=whSimilarity(chain.prompt,chain.keywords,chain.finalGuess);
    chain.similarity=Math.round(sim.score*100);
    chain.matched=sim.matched; chain.anyMatch=sim.anyMatch;
    chain.guesserPoints=sim.anyMatch
      ? Math.max(5,Math.round(sim.score*20)) : 0;
    chain.ownerPoints=sim.anyMatch
      ? Math.max(2,Math.round(sim.score*10)) : 0;
    if(chain.guesserId&&w.scores[chain.guesserId]!=null)
      w.scores[chain.guesserId]+=chain.guesserPoints;
    if(w.scores[chain.ownerId]!=null)
      w.scores[chain.ownerId]+=chain.ownerPoints;
    // Intermediate match marks (NEBIN): randu perude text thammil match
    // aayaal (prompt vs intermediate description, description vs
    // description) randu perkkum +5 veetham, chain-il oralikku max +10.
    // Prompt vs final guess already guesser/owner points-il und, double illa.
    chain.matchPoints={}; chain.matches=[];
    const entries=[{playerId:chain.ownerId,text:chain.prompt,prompt:true},
      ...chain.steps.map((st,i)=>({playerId:st.playerId,text:st.text||'',
        type:st.type,step:i})).filter(e=>e.type==='describe'&&e.text.trim())];
    for(let i=0;i<entries.length;i++) for(let j=i+1;j<entries.length;j++){
      const a=entries[i], b=entries[j];
      if(a.playerId===b.playerId) continue;
      if(a.prompt&&b.step===chain.steps.length-1) continue;
      const m=a.prompt?whSimilarity(a.text,chain.keywords,b.text)
        :whSimilarity(a.text,[],b.text);
      if(!m.anyMatch) continue;
      const awarded=[];
      for(const e of [a,b]){
        const cur=chain.matchPoints[e.playerId]||0;
        const add=Math.min(5,10-cur);
        if(add>0){ chain.matchPoints[e.playerId]=cur+add; awarded.push(e.playerId);
          if(w.scores[e.playerId]!=null) w.scores[e.playerId]+=add; }
      }
      if(awarded.length) chain.matches.push({ aId:a.playerId, bId:b.playerId,
        words:m.matched.slice(0,3), points:5 });
    }
  }
  w.submissions={}; w.drafts={};
  room.phase='wh-reveal'; room.deadline=null;
  w.revealChain=0; w.revealStep=0;
  room.commentary='Chain kazhinju! Ini funny reveal kaanam 😂';
  room.lastActivity=Date.now();
}
function whSubmit(room, player, body){
  const w=normalizeWhispers(room);
  if(room.phase!=='wh-play') return;
  const mine=whMyAssignment(room,player.id);
  if(!mine||mine.submitted) return;
  if(mine.type==='draw'){
    const strokes=whSanitizeStrokes(body&&body.strokes);
    w.submissions[player.id]={ chainIdx:mine.chainIdx, strokes, at:Date.now() };
  } else {
    const text=String((body&&body.text)||'').trim().slice(0,240);
    if(!text) return;
    w.submissions[player.id]={ chainIdx:mine.chainIdx, text, at:Date.now() };
  }
  room.lastActivity=Date.now();
  const present=w.order.filter(id=>room.players.some(p=>p.id===id));
  if(present.length&&present.every(id=>w.submissions[id])) whAdvanceStep(room);
}
function whDraftSave(room, player, body){
  // Minimal autosave: same sanitize/caps as submit, never marks submitted,
  // never advances the step. Used at deadline if player disconnects.
  const w=normalizeWhispers(room);
  if(room.phase!=='wh-play') return;
  const mine=whMyAssignment(room,player.id);
  if(!mine||mine.submitted) return;
  if(mine.type==='draw'){
    w.drafts[player.id]={ chainIdx:mine.chainIdx, step:w.step,
      strokes:whSanitizeStrokes(body&&body.strokes), at:Date.now() };
  } else {
    w.drafts[player.id]={ chainIdx:mine.chainIdx, step:w.step,
      text:String((body&&body.text)||'').slice(0,240), at:Date.now() };
  }
  room.lastActivity=Date.now();
}
function whRevealNext(room){
  const w=normalizeWhispers(room);
  if(room.phase!=='wh-reveal') return;
  const chain=w.chains[w.revealChain];
  if(!chain){ whToFinished(room); return; }
  // revealStep 0 = original prompt; then each step; last = score.
  if(w.revealStep<chain.steps.length){ w.revealStep++; }
  else if(w.revealChain<w.chains.length-1){ w.revealChain++; w.revealStep=0; }
  else { whToFinished(room); return; }
  room.lastActivity=Date.now();
}
function whToFinished(room){
  const w=normalizeWhispers(room);
  room.phase='wh-finished'; room.deadline=null;
  room.commentary='Malayali Whispers kazhinju!';
  room.punishment=freshPunishment(room);
  room.punishmentOpen=true; room.punishmentReady=true;
  room.lastActivity=Date.now();
}
function whDeadline(room, now){
  if(room.phase!=='wh-play'||!room.deadline||now<room.deadline) return false;
  whAdvanceStep(room);
  return true;
}
function whRemovePlayer(room, playerId){
  const w=normalizeWhispers(room);
  if(room.phase!=='wh-play') return;
  // Keep their submission/draft: a disconnected player's drawing must
  // still reach the next player / reveal, not turn blank.
  const present=w.order.filter(id=>room.players.some(p=>p.id===id));
  if(present.length&&present.every(id=>w.submissions[id])) whAdvanceStep(room);
}
function publicWhispers(room, viewer){
  const w=normalizeWhispers(room);
  const meId=viewer.playerId||null;
  // Whispers points ella chain-inum reveal-inu munpe calculate cheyyum,
  // pakshe scoreboard chain-by-chain running total mathram kaanikkanam:
  // reveal cheytha chain vareyulla points, final totals leak aavaruthu.
  const whIds=(w.order&&w.order.length?w.order:room.players.map(p=>p.id));
  const whNameOf=id=>{ const p=room.players.find(x=>x.id===id);
    return p?p.name:((w.names&&w.names[id]&&w.names[id].name)||'?'); };
  const whAvatarOf=id=>{ const p=room.players.find(x=>x.id===id);
    return p?p.avatar||null:((w.names&&w.names[id]&&w.names[id].avatar)||null); };
  const whRunningScores=()=>{
    const totals={}; whIds.forEach(id=>totals[id]=0);
    if(room.phase==='wh-finished'){
      whIds.forEach(id=>totals[id]=w.scores[id]||0);
    } else if(room.phase==='wh-reveal'){
      const chain=w.chains[w.revealChain];
      const scored=!!chain && w.revealStep>=chain.steps.length;
      const upto=Math.min(w.chains.length,(w.revealChain||0)+(scored?1:0));
      w.chains.slice(0,upto).forEach(c=>{
        if(c.guesserId&&totals[c.guesserId]!=null) totals[c.guesserId]+=c.guesserPoints||0;
        if(totals[c.ownerId]!=null) totals[c.ownerId]+=c.ownerPoints||0;
        Object.entries(c.matchPoints||{}).forEach(([id,pts])=>{
          if(totals[id]!=null) totals[id]+=pts||0; });
      });
    }
    // Ella kalikkarum scoreboard-il, exited aalum missing aavilla.
    return rankedScoreList(whIds.map(id=>({playerId:id,name:whNameOf(id),
      avatar:whAvatarOf(id),score:totals[id]||0})));
  };
  const scoreList=whRunningScores();
  const inPlay=room.phase==='wh-play';
  const mine=inPlay?whMyAssignment(room,meId):null;
  const nameOf=whNameOf;
  const avatarOf=whAvatarOf;
  let reveal=null;
  if(room.phase==='wh-reveal'||room.phase==='wh-finished'){
    const chain=w.chains[w.revealChain];
    if(chain&&room.phase==='wh-reveal'){
      reveal={ chainIndex:w.revealChain, chainCount:w.chains.length,
        ownerId:chain.ownerId, ownerName:nameOf(chain.ownerId),
        ownerAvatar:avatarOf(chain.ownerId),
        prompt:chain.prompt, revealStep:w.revealStep,
        totalSteps:chain.steps.length,
        steps:chain.steps.slice(0,w.revealStep).map(s=>({
          type:s.type, playerId:s.playerId, name:s.name||nameOf(s.playerId),
          avatar:s.avatar||avatarOf(s.playerId),
          text:s.type==='describe'?(s.text||''):null,
          strokes:s.type==='draw'?(s.strokes||[]):null })),
        // Ella chain cards/people-um (content leak illa, peru mathram):
        // prompt owner, oro step aalum, final guesser — aarum missing illa.
        people:[{card:0,kind:'prompt',playerId:chain.ownerId,
            name:nameOf(chain.ownerId),avatar:avatarOf(chain.ownerId)},
          ...chain.steps.map((s,i)=>({card:i+1,kind:s.type,playerId:s.playerId,
            name:s.name||nameOf(s.playerId),avatar:s.avatar||avatarOf(s.playerId)})),
          {card:chain.steps.length+1,kind:'guess',playerId:chain.guesserId,
            name:nameOf(chain.guesserId),avatar:avatarOf(chain.guesserId)}],
        matches:w.revealStep>=chain.steps.length
          ?(chain.matches||[]).map(m=>({aId:m.aId,bId:m.bId,
              aName:nameOf(m.aId),bName:nameOf(m.bId),
              words:m.words||[],points:m.points||5})):[],
        scored:w.revealStep>=chain.steps.length,
        funnyComment:whFunnyComment(chain,w.revealStep,w.revealChain),
        finalGuess:w.revealStep>=chain.steps.length?chain.finalGuess:null,
        similarity:w.revealStep>=chain.steps.length?chain.similarity:null,
        matched:w.revealStep>=chain.steps.length?chain.matched:[],
        anyMatch:w.revealStep>=chain.steps.length?chain.anyMatch:false,
        guesserId:chain.guesserId, guesserName:nameOf(chain.guesserId),
        guesserPoints:chain.guesserPoints, ownerPoints:chain.ownerPoints,
        points:(()=>{ const pts={};
          if(w.revealStep>=chain.steps.length){
            if(chain.guesserId) pts[chain.guesserId]=(pts[chain.guesserId]||0)+(chain.guesserPoints||0);
            pts[chain.ownerId]=(pts[chain.ownerId]||0)+(chain.ownerPoints||0);
            Object.entries(chain.matchPoints||{}).forEach(([id,p])=>{
              pts[id]=(pts[id]||0)+(p||0); });
          } return pts; })(),
        scores:scoreList };
    }
  }
  // Finished: compact chain summaries for the score screen.
  const summaries=room.phase==='wh-finished' ? w.chains.map(chain=>({
    ownerName:nameOf(chain.ownerId), prompt:chain.prompt,
    finalGuess:chain.finalGuess, similarity:chain.similarity,
    matched:chain.matched, anyMatch:chain.anyMatch,
    guesserName:nameOf(chain.guesserId),
    guesserPoints:chain.guesserPoints, ownerPoints:chain.ownerPoints,
    matchPoints:chain.matchPoints||{},
    matches:(chain.matches||[]).map(m=>({aName:nameOf(m.aId),
      bName:nameOf(m.bId),words:m.words||[],points:m.points||5})) })) : null;
  return {
    label:'Malayali Whispers', drawSec:w.drawSec,
    describeSec:Math.max(30,Math.round(w.drawSec*0.75)),
    step:w.step||0, totalSteps:w.totalSteps||0,
    stepType:inPlay?whStepType(w.step):null,
    submittedIds:inPlay?Object.keys(w.submissions):[],
    playerCount:w.order.length||room.players.length,
    // Private task ONLY on the assignee's own phone. TV/host and other
    // players never receive prompts, drawings or descriptions in play.
    myTask:mine?{ type:mine.type, submitted:mine.submitted,
      inputKind:mine.input.kind,
      text:mine.input.kind!=='drawing'?mine.input.text:null,
      strokes:mine.input.kind==='drawing'?mine.input.strokes:null,
      draftStrokes:mine.type==='draw'&&w.drafts[meId]&&w.drafts[meId].step===w.step
        ?(w.drafts[meId].strokes||[]):null,
      draftText:mine.type==='describe'&&w.drafts[meId]&&w.drafts[meId].step===w.step
        ?(w.drafts[meId].text||''):null }:null,
    scores:scoreList, reveal, summaries,
    funnyLine:room.phase==='wh-finished'&&scoreList.length
      ? '🏆 '+scoreList[0].name+' jayichu, adipoli! · 😂 Last aayavar punishment-inu ready aayikko!'
      : null,
    winners:room.phase==='wh-finished'&&scoreList.length
      ? scoreList.filter(s=>s.score===scoreList[0].score) : null,
  };
}


function publicImposter(room, viewer){
  const im=normalizeImposter(room);
  const meId=viewer.playerId||null;
  const inRound=['imp-clue','imp-draw','imp-discuss','imp-vote','imp-guess','imp-reveal'].includes(room.phase);
  const isImp=!!(meId && im.imposterIds.includes(meId));
  const revealed=['imp-guess','imp-reveal','imp-finished'].includes(room.phase);
  const scoreList=rankedScoreList(room.players.map(p=>({playerId:p.id,name:p.name,avatar:p.avatar||null,score:im.scores[p.id]||0})));
  return {
    category:im.category, categoryLabel:IMP_CATEGORY_LABELS[im.category],
    rounds:im.rounds, round:im.round||0, clueRound:im.clueRound||1, clueRounds:im.clueRounds||3, imposterCount:im.imposterCount, variant:im.variant, drawSec:IMP_DRAW_SEC, drawRound:im.drawRound||1, drawRounds:im.drawRounds||3,
    order:im.order.filter(id=>room.players.some(p=>p.id===id)),
    clueIndex:im.clueIndex, clueSec:IMP_CLUE_SEC, currentClueId:room.phase==='imp-clue'?impCurrentClueId(room):null,
    // Private word ONLY on own phone. TV/host and other players never get it.
    myWord: inRound && meId && room.players.some(p=>p.id===meId) ? (isImp?im.similarWord:im.secretWord) : null,
    isImposter: inRound && meId ? isImp : null,
    myVote: meId ? (im.votes[meId]||null) : null,
    // Kallan powers ONLY on the imposter's own phone.
    myPowers: (inRound && isImp) ? { skipLeft:!(im.powers[meId]&&im.powers[meId].skipUsed),
      hintLeft:!(im.powers[meId]&&im.powers[meId].hintUsed),
      hint:(im.powers[meId]&&im.powers[meId].hint)||null } : null,
    // Real-time voting status: WHO has voted (never their target) so TV +
    // phones can show Vote cheythu / Waiting live. Targets stay hidden
    // until reveal (only own myVote above is exposed, to oneself).
    drawnIds:room.players.filter(p=>im.drawings[p.id]).map(p=>p.id),
    myDrawingSubmitted:!!(meId && im.drawings[meId]),
    myDraftStrokes:(room.phase==='imp-draw' && meId && !im.drawings[meId]) ? (im.drawDrafts[meId]||null) : null,
    // Real-time: varakkumbol thanne drawings TV-yilum mattullavarude
    // phone-ilum live (draft strokes). Vote-il 3 round drawings-um.
    drawings: room.phase==='imp-draw'
      ? room.players.map(p=>({playerId:p.id,name:p.name,avatar:p.avatar||null,
          strokes:im.drawings[p.id]||im.drawDrafts[p.id]||[],
          submitted:!!im.drawings[p.id]}))
      : ['imp-vote','imp-guess','imp-reveal','imp-finished'].includes(room.phase)
      ? room.players.map(p=>({playerId:p.id,name:p.name,avatar:p.avatar||null,
          strokes:(im.drawHistory[im.drawHistory.length-1]?.drawings||{})[p.id]||im.drawings[p.id]||[],
          rounds:im.drawHistory.map(h=>({round:h.round,strokes:h.drawings[p.id]||[]}))})) : [],
    votedIds:room.players.filter(p=>im.votes[p.id]).map(p=>p.id),
    waitingIds:room.players.filter(p=>!im.votes[p.id]).map(p=>p.id),
    votedCount:room.players.filter(p=>im.votes[p.id]).length,
    scores:scoreList,
    reveal: revealed ? im.reveal : null,
    // All words played so far — only after a reveal, never during clue rounds.
    history: revealed ? im.history : [],
    guessOptions: room.phase==='imp-guess' && meId===im.guessBy ? im.guessOptions : null,
    guessBy: revealed ? im.guessBy : null,
    guessResult: room.phase==='imp-reveal' ? im.guessResult : null,
    winners: room.phase==='imp-finished' && scoreList.length
      ? scoreList.filter(s=>s.score===scoreList[0].score) : null,
  };
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

// One Durable Object instance holds every room. Party-game scale is tiny,
// and a single instance makes room-code uniqueness and the same-day
// no-repeat film list trivially consistent.
export class GameDO {
  constructor(state, env) {
    this.state = state;
    this.rooms = {};          // code -> room
    this.usedDay = todayKey();
    this.usedToday = [];      // lower-case titles used today
    this.visits = 0;          // stored visit pings since counter deploy (every page visit)
    // Cloudflare total 1,060 + today 35 at Dec 30 2026 01:08 GMT. Offsets are
    // calculated once from stored counters so already-counted visits are not
    // double-counted; after that every new visit increases both totals live.
    this.visitsBaseVersion = null;
    this.visitsBaseOffset = 1060;
    this.visitsToday = 0;
    this.visitsTodayDate = todayKey();
    this.visitsTodayOffset = 0;
    this.visitSeen = {};      // legacy field, kept for saved-state compatibility
    this.gamesPlayed = 0;     // successful game starts since 30 Dec 2026
    this.gamesPlayedByType = {}; // gameType -> starts since 30 Dec 2026
    this.demographics = {};   // visitorId -> {country,age,gender,updated} (admin graphs)
    this.bugs = [];           // bug complaints {id,at,text,name,code,gameType}
    this.ownerPin = null;     // {salt,hash} first-set owner PIN
    this.ownerFails = 0; this.ownerLockUntil = 0;
    state.blockConcurrencyWhile(async () => {
      const saved = await state.storage.get('game');
      if (saved) {
        this.rooms = saved.rooms || {};
        this.usedDay = saved.usedDay || todayKey();
        this.usedToday = saved.usedToday || [];
        this.visits = saved.visits || 0;
        this.visitsBaseVersion = saved.visitsBaseVersion || null;
        this.visitsBaseOffset = Number.isFinite(saved.visitsBaseOffset)
          ? saved.visitsBaseOffset : 1060;
        this.visitsToday = saved.visitsToday || 0;
        this.visitsTodayDate = saved.visitsTodayDate || todayKey();
        this.visitsTodayOffset = Number.isFinite(saved.visitsTodayOffset)
          ? saved.visitsTodayOffset : 0;
        this.visitSeen = saved.visitSeen || {};
        this.gamesPlayed = saved.gamesPlayed || 0;
        this.gamesPlayedByType = saved.gamesPlayedByType || {};
        this.demographics = saved.demographics || {};
        this.bugs = saved.bugs || [];
        this.ownerPin = saved.ownerPin || null;
      }
    });
  }

  async save() {
    await this.state.storage.put('game', {
      rooms: this.rooms, usedDay: this.usedDay, usedToday: this.usedToday,
      visits: this.visits, visitSeen: this.visitSeen,
      visitsBaseVersion: this.visitsBaseVersion,
      visitsBaseOffset: this.visitsBaseOffset,
      visitsToday: this.visitsToday, visitsTodayDate: this.visitsTodayDate,
      visitsTodayOffset: this.visitsTodayOffset,
      gamesPlayed: this.gamesPlayed, gamesPlayedByType: this.gamesPlayedByType,
      demographics: this.demographics,
      bugs: this.bugs, ownerPin: this.ownerPin,
    });
    // Wake up at the next deadline / presence expiry even if nobody polls.
    let next = null;
    const consider = t => { if (t && (next === null || t < next)) next = t; };
    for (const room of Object.values(this.rooms)) {
      consider(room.deadline); consider(room.actorWaitUntil);
      if (room.phase === 'finished') consider(this.roomLastActivity(room) + PRESENCE.roomMs);
      if (['ready', 'ready-start'].includes(room.phase)) {
        const actor = room.players.find(p => p.id === room.actorId);
        if (actor && actor.lastSeen) consider(actor.lastSeen + PRESENCE.actorMs + 1);
      }
    }
    if (next !== null) await this.state.storage.setAlarm(Math.max(next, Date.now() + 250));
  }

  async alarm() {
    this.processDeadlines();
    await this.save();
  }

  // ---- visit totals (admin dashboard mathram) ----
  rollVisitDay() {
    const day = todayKey();
    if (this.visitsTodayDate !== day) {
      this.visitsTodayDate = day;
      this.visitsToday = 0;
      this.visitsTodayOffset = 0;
    }
  }
  syncVisitBases() {
    const version = 'cloudflare-2026-12-30-total1060-today35';
    if (this.visitsBaseVersion !== version) {
      this.rollVisitDay();
      this.visitsBaseOffset = 1060 - this.visits;
      this.visitsTodayOffset = this.visitsTodayDate === '2026-12-30'
        ? 35 - this.visitsToday : 0;
      this.visitsBaseVersion = version;
    }
    this.rollVisitDay();
  }
  visitTotals() {
    this.syncVisitBases();
    return {
      visits: this.visitsBaseOffset + this.visits,
      visitsToday: this.visitsTodayOffset + this.visitsToday,
    };
  }

  countGamePlayed(room) {
    if (todayKey() < '2026-12-30') return; // counting starts 30 Dec 2026
    const type = ALL_GAME_TYPES.includes(room.gameType) ? room.gameType : 'keri';
    this.gamesPlayed++;
    this.gamesPlayedByType[type] = (this.gamesPlayedByType[type] || 0) + 1;
  }
  gamesPlayedStats() {
    return {
      gamesPlayed: this.gamesPlayed,
      gamesPlayedByType: Object.fromEntries(Object.entries(this.gamesPlayedByType).filter(([type])=>ALL_GAME_TYPES.includes(type))),
      gamesPlayedSince: '2026-12-30',
    };
  }

  upsertDemographics(body) {
    const vid = String(body.visitorId || '');
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(vid)) return false;
    const ages = ['under18','18-24','25-34','35-44','45+'];
    const genders = ['female','male','other'];
    const prev = this.demographics[vid] || {};
    const country = String((body._geo && body._geo.country) || prev.country || '')
      .toUpperCase().replace(/[^A-Z]/g,'').slice(0,2);
    this.demographics[vid] = {
      country: country || '',
      age: ages.includes(body.age) ? body.age : (body.age === '' ? '' : (prev.age || '')),
      gender: genders.includes(body.gender) ? body.gender
        : (body.gender === '' ? '' : (prev.gender || '')),
      updated: Date.now(),
    };
    const ids = Object.keys(this.demographics);
    if (ids.length > 10000) { // cap storage, drop oldest profiles
      ids.sort((a,b)=>(this.demographics[a].updated||0)-(this.demographics[b].updated||0));
      for (const id of ids.slice(0, ids.length - 10000)) delete this.demographics[id];
    }
    return true;
  }
  demographicStats() {
    const countries = {}, ageGroups = {}, genders = {};
    const profiles = Object.values(this.demographics);
    for (const d of profiles) {
      const c = d.country || 'Unknown';
      countries[c] = (countries[c] || 0) + 1;
      const a = d.age || 'unknown';
      ageGroups[a] = (ageGroups[a] || 0) + 1;
      const g = d.gender || 'unknown';
      genders[g] = (genders[g] || 0) + 1;
    }
    return { totalProfiles: profiles.length, countries, ageGroups, genders };
  }

  // ---- film tracking (same-day no repeats) ----
  rollDay() {
    const t = todayKey();
    if (t !== this.usedDay) { this.usedDay = t; this.usedToday = []; }
  }
  markUsed(title) { this.rollDay(); this.usedToday.push(title.toLowerCase()); }
  isUsed(title) { this.rollDay(); return this.usedToday.includes(title.toLowerCase()); }

  // ---- game helpers (same rules as server.js) ----
  teamPlayers(room, t) { return room.players.filter(p => p.team === t); }
  teamCountOf(room) { return [2, 3, 4].includes(room.teamCount) ? room.teamCount : 2; }
  normalizeRoom(room) {
    // Rooms saved before multi-team support get defaults.
    room.teamCount = this.teamCountOf(room);
    if (![5, 10, 15, 20].includes(room.moviesPerTeam)) room.moviesPerTeam = 5;
    if (room.punishmentOpen == null) room.punishmentOpen = !!room.punishment;
    if (room.punishmentReady == null) room.punishmentReady = !!room.punishment;
    const tc = room.teamCount;
    const fit = (arr, v) => Array.from({ length: tc }, (_, i) => arr && arr[i] != null ? arr[i] : v);
    room.scores = fit(room.scores, 0); room.swapsLeft = fit(room.swapsLeft, 1);
    room.actorCursor = fit(room.actorCursor, 0);
    seedActorQueuesMidGame(room);
    seedUsedFilms(room);
    ensurePunishDecks(room);
    // Mid-game: never shrink, but raise turns so everyone acts once.
    if ((!room.gameType || room.gameType === 'keri') && !room.suddenDeath
        && ['ready','ready-start','acting','steal','reveal'].includes(room.phase))
      room.totalTurns = Math.max(room.totalTurns || 0, abhinayaTotalTurns(room),
        tc * (room.equalTurnsPerTeam || 0));
    if (!Array.isArray(room.actorQueues)) room.actorQueues = [];
    room.actorQueues = Array.from({ length: tc }, (_, t) =>
      fairQueueSync(room.actorQueues[t], room.players.filter(p => p.team === t).map(p => p.id)));
    if (!Array.isArray(room.sdTeams)) room.sdTeams = [];
    if (room.sdIndex == null) room.sdIndex = 0;
    if (room.currentTeamIdx == null) room.currentTeamIdx = room.turnIndex % tc;
    if (!room.reconnect || typeof room.reconnect !== 'object') room.reconnect = {};
    if (room.hostLastSeen == null) room.hostLastSeen = room.created || 0;
    if (room.lastActivity == null) room.lastActivity = room.created || 0;
    if (!Array.isArray(room.markedAwards)) room.markedAwards = [];
    if (room.awardSeq == null) room.awardSeq = 0;
    if (!Array.isArray(room.lobbyScoreAdjust)) room.lobbyScoreAdjust = Array(tc).fill(0);
    if (room.phase === 'ready' && room.film && room.actorWaitUntil == null
        && room.actorTurnAt == null) {
      // Legacy live turn: if actor phone is away, pause think clock.
      const actor = room.players.find(p => p.id === room.actorId);
      room.actorTurnAt = Date.now();
      if (actor && !(actor.lastSeen && Date.now() - actor.lastSeen <= PRESENCE.connectedMs)) {
        room.actorWaitUntil = Date.now() + ACTOR_WAIT_MS;
        room.deadline = null;
      }
    }
    if (room.phase === 'ready' && room.film && !room.deadline && !room.actorWaitUntil)
      room.deadline = Date.now() + THINK_SEC * 1000;
    if (room.phase === 'ready-start') room.deadline = null; // waiting for actor Start tap
    normalizeImposter(room); normalizeMini(room); normalizeWhispers(room);
    return room;
  }
  balanceTeams(room) {
    const tc = this.teamCountOf(room);
    const shuffled = [...room.players].sort(() => Math.random() - 0.5);
    shuffled.forEach((p, i) => p.team = i % tc);
  }

  // Lobby counts only: move the last player of the biggest team to the
  // smallest until counts differ by at most 1. No shuffle, order preserved.
  rebalanceCounts(room) {
    const tc = this.teamCountOf(room);
    for (;;) {
      const counts = [...Array(tc).keys()].map(t => this.teamPlayers(room, t).length);
      const big = counts.indexOf(Math.max(...counts));
      const small = counts.indexOf(Math.min(...counts));
      if (counts[big] - counts[small] <= 1) return;
      const members = this.teamPlayers(room, big);
      members[members.length - 1].team = small;
    }
  }
  // Kadakk Purathu: actually remove the player so rejoining as a new
  // player does not leave the old one behind in the room.
  removePlayer(room, playerId, opts = {}) {
    const idx = room.players.findIndex(p => p.id === playerId);
    if (idx < 0) return false;
    const wasActor = room.actorId === playerId;
    snapshotRemovedPlayer(room, room.players[idx], opts); // accidental exit: same code+peru restores
    room.players.splice(idx, 1);
  if (Array.isArray(room.actorQueues)) room.actorQueues.forEach(q => fairQueueRemove(q, playerId));
    impRemovePlayer(room, playerId); miniRemovePlayer(room, playerId); whRemovePlayer(room, playerId); peruRemovePlayer(room, playerId); winkRemovePlayer(room, playerId); higherRemovePlayer(room, playerId); proveRemovePlayer(room, playerId); paraRemovePlayer(room, playerId); tourneyRemovePlayer(room, playerId); duelRemovePlayer(room, playerId);
    if (room.phase === 'lobby') {
      this.normalizeRoom(room);
      this.rebalanceCounts(room);
    } else if (room.phase === 'finished') {
      // Drop not-yet-punished queue entries for the leaver; keep results.
      const pun = ensurePunishment(room);
      if (pun && Array.isArray(pun.queue)) {
        for (let i = pun.queue.length - 1; i >= 0; i--) {
          if (pun.queue[i].playerId === playerId && !pun.results[i]) pun.queue.splice(i, 1);
        }
        if (pun.currentIndex > pun.queue.length) pun.currentIndex = pun.queue.length;
        mirrorCurrent(pun);
      }
    } else if (wasActor && ['ready', 'ready-start', 'acting', 'steal'].includes(room.phase) && room.film) {
      // Actor left mid-turn: end the turn with no points instead of hanging.
      room.commentary = 'Actor kadannu poyi! Adutha turn.';
      this.endTurn(room, 'timeout', null, 0);
    }
    return true;
  }
  // ---- presence (live heartbeat) ----
  isConnected(p, now = Date.now()) { return !!(p && p.lastSeen && now - p.lastSeen <= PRESENCE.connectedMs); }
  touchPlayer(room, playerId, now = Date.now()) {
    const p = room.players.find(x => x.id === playerId);
    if (p) { p.lastSeen = now; room.lastActivity = now;
      if (room.phase === 'ready' && room.actorId === playerId && room.actorWaitUntil) {
        room.actorWaitUntil = null;
        room.deadline = now + THINK_SEC * 1000; // actor arrived: normal think
      } }
    return p || null;
  }
  touchHost(room, now = Date.now()) { room.hostLastSeen = now; room.lastActivity = now; }
  roomLastActivity(room) {
    let t = Math.max(room.created || 0, room.hostLastSeen || 0, room.lastActivity || 0);
    for (const p of room.players || []) if (p.lastSeen && p.lastSeen > t) t = p.lastSeen;
    return t;
  }
  prunePresence(room, now = Date.now()) {
    this.normalizeRoom(room);
    for (const [pid, snap] of Object.entries(room.reconnect))
      if (!snap || now - snap.removedAt > PRESENCE.reconnectMs) delete room.reconnect[pid];
    // No lobby/mid-game expiry: screen-off players stay in their team
    // till the game ends. Only Kadakk Purathu / host kick removes them.
    if (['ready', 'ready-start'].includes(room.phase) && room.film) {
      // Actor phone died before starting: don't hang the game forever.
      const actor = room.players.find(p => p.id === room.actorId);
      if (room.actorWaitUntil && now <= room.actorWaitUntil) {
        // Picked actor hasn't opened phone yet: think clock paused,
        // turn not burned (cap ACTOR_WAIT_MS).
      } else if (actor && (room.actorWaitUntil
          || !actor.lastSeen || now - actor.lastSeen > PRESENCE.actorMs)) {
        room.actorWaitUntil = null;
        room.commentary = 'Actor connection poyi! Adutha turn.';
        this.endTurn(room, 'timeout', null, 0);
      }
    }
  }
  // Touch the requester first (their poll IS the heartbeat), then prune
  // everyone else. Finished rooms idle >2h are deleted before any touch; live rooms never expire.
  touchFromBody(path, body) {
    if (!['/api/state', '/api/host', '/api/act', '/api/join'].includes(path)) return;
    const room = this.getRoom(body);
    if (!room) return;
    const now = Date.now();
    if (room.phase === 'finished' && now - this.roomLastActivity(room) > PRESENCE.roomMs) { delete this.rooms[room.code]; return; }
    if (body.hostToken && body.hostToken === room.hostToken) this.touchHost(room, now);
    if (body.playerId) this.touchPlayer(room, body.playerId, now);
    this.prunePresence(room, now);
  }
  smallestTeam(room) {
    const tc = this.teamCountOf(room); let best = 0;
    for (let t = 1; t < tc; t++) if (this.teamPlayers(room, t).length < this.teamPlayers(room, best).length) best = t;
    return best;
  }
  poolFor(room) {
    if (room.language === 'mixed') return [...FILMS.malayalam, ...FILMS.tamil, ...FILMS.hindi, ...FILMS.english];
    return FILMS[room.language] || FILMS.malayalam;
  }
  drawFilm(room) {
    const film = pickFilm(room, this.poolFor(room), t => this.isUsed(t), room.language);
    this.markUsed(film.title); // same-day guard across rooms
    return film;
  }
  currentTeam(room) {
    return room.currentTeamIdx != null ? room.currentTeamIdx : room.turnIndex % this.teamCountOf(room);
  }
  stealTeamOf(room) { return (this.currentTeam(room) + 1) % this.teamCountOf(room); }
  isSuperRound(room) { return !room.suddenDeath && room.turnIndex >= room.totalTurns - this.teamCountOf(room); }

  setupTurn(room) {
    this.normalizeRoom(room);
    const team = room.suddenDeath && room.sdTeams.length
      ? room.sdTeams[room.sdIndex % room.sdTeams.length]
      : room.turnIndex % this.teamCountOf(room);
    room.currentTeamIdx = team;
    const members = this.teamPlayers(room, team);
    if (!members.length) return;
    // Strict equal division: fewest turns first, connection ignored.
    const byId = Object.fromEntries(members.map(p => [p.id, p]));
    const pickRes = fairPick(room.actorQueues[team], members.map(p => p.id), 1);
    room.actorQueues[team] = pickRes.state;
    const actor = byId[pickRes.picked[0]] || members[0];
    room.actorCursor[team]++;
    room.actorId = actor.id;
    room.film = this.drawFilm(room);
    room.hintUsed = false;
    room.phase = 'ready';
    room.actorTurnAt = Date.now();
    if (actor.lastSeen && Date.now() - actor.lastSeen <= PRESENCE.connectedMs) {
      room.actorWaitUntil = null;
      room.deadline = Date.now() + THINK_SEC * 1000; // think max 20s, then Start
    } else {
      room.actorWaitUntil = Date.now() + ACTOR_WAIT_MS; // pause till actor opens phone
      room.deadline = null;
    }
    room.lastReveal = null;
    room.commentary = this.isSuperRound(room) ? pick(COMMENTARY.super)
      : room.suddenDeath ? 'Sudden death! Aaru jayikkum?' : pick(COMMENTARY.start);
  }

  finishGame(room) {
    room.phase = 'finished';
    room.punishmentOpen = false; room.punishmentReady = false;
    room.deadline = null;
    const top = Math.max(...room.scores);
    const leaders = room.scores.map((v, i) => v === top ? i : -1).filter(i => i >= 0);
    room.winner = leaders.length === 1 ? leaders[0] : -1;
    room.commentary = pick(COMMENTARY.winner);
    const by = key => [...room.players].sort((a, b) => b.stats[key] - a.stats[key])[0];
    const awards = [];
    const add = (label, p, val) => { if (p && val > 0) awards.push({ label, name: p.name, value: val, playerId: p.id, avatar: p.avatar || null }); };
    add('Best Actor', by('actedCorrect'), by('actedCorrect')?.stats.actedCorrect);
    add('Most Passes', by('passes'), by('passes')?.stats.passes);
    add('Steal King/Queen', by('steals'), by('steals')?.stats.steals);
    add('Sticker Star', by('stickers'), by('stickers')?.stats.stickers);
    room.awards = awards;
  }

  endTurn(room, result, pointsTeam, points) {
    const actor = room.players.find(p => p.id === room.actorId);
    room.history.push({ title: room.film.title, team: this.currentTeam(room), actor: actor?.name, result });
    room.lastReveal = { title: room.film.title, year: room.film.year, result, points, pointsTeam };
    room.phase = 'reveal';
    room.deadline = Date.now() + 6000; // auto-advance after 6s (or host taps next)
  }

  advance(room) {
    this.normalizeRoom(room);
    if (!room.suddenDeath) {
      room.turnIndex++;
      if (room.turnIndex >= room.totalTurns) {
        const top = Math.max(...room.scores);
        const tied = room.scores.map((v, i) => v === top ? i : -1).filter(i => i >= 0);
        if (tied.length > 1) {
          room.suddenDeath = true; room.sdTeams = tied; room.sdIndex = 0; this.setupTurn(room);
        } else this.finishGame(room);
      } else this.setupTurn(room);
    } else {
      // Sudden death: every tied team gets one turn per round; after a full
      // round a unique leader wins, otherwise tied leaders play another round.
      room.turnIndex++; room.sdIndex++;
      if (room.sdIndex % room.sdTeams.length === 0) {
        const top = Math.max(...room.sdTeams.map(t => room.scores[t]));
        const leaders = room.sdTeams.filter(t => room.scores[t] === top);
        if (leaders.length === 1) { this.finishGame(room); return; }
        room.sdTeams = leaders; room.sdIndex = 0;
      }
      this.setupTurn(room);
    }
  }

  // Timer engine: deadlines are processed on every request (clients poll
  // every second) and by the Durable Object alarm as a backstop.
  processDeadlines() {
    const now = Date.now();
    for (const room of Object.values(this.rooms)) {
      if (room.phase === 'finished' && now - this.roomLastActivity(room) > PRESENCE.roomMs) { delete this.rooms[room.code]; continue; }
      this.prunePresence(room, now);
      if (!room.deadline || now < room.deadline) continue;
      if (impDeadline(room, now)) continue;
      if (miniDeadline(room, now)) continue;
      if (whDeadline(room, now)) continue;
      if (peruDeadline(room, now)) continue;
      if (higherDeadline(room, now)) continue;
      if (proveDeadline(room, now)) continue;
      if (paraDeadline(room, now)) continue;
      if (tourneyDeadline(room, now)) continue;
      if (duelDeadline(room, now)) continue;
      if (room.phase === 'ready') {
        // Think time over: acting does NOT auto-start (NEBIN). Actor taps
        // the Start button on their phone; timer starts only then.
        room.phase = 'ready-start';
        room.deadline = null;
        room.commentary = 'Think time kazhinju! Actor start cheyyan kaathirikkunnu...';
      } else if (room.phase === 'acting') {
        room.phase = 'steal';
        room.deadline = now + 15000;
        room.commentary = pick(COMMENTARY.timeout);
      } else if (room.phase === 'steal') {
        this.endTurn(room, 'timeout', null, 0);
      } else if (room.phase === 'reveal') {
        this.advance(room);
      }
    }
  }

  publicState(room, viewer) {
    normalizeImposter(room); // deleted game (Emoji Padam) -> Abhinaya lobby, never stuck
    const actor = room.players.find(p => p.id === room.actorId);
    const isActor = viewer.playerId && viewer.playerId === room.actorId;
    return {
      code: room.code, phase: room.phase, gameType: room.gameType || 'keri', imposter: publicImposter(room, viewer), mini: publicMini(room, viewer), whispers: publicWhispers(room, viewer), peru: publicPeru(room, viewer), wink: publicWink(room, viewer), higher: publicHigher(room, viewer), prove: publicProve(room, viewer), para: publicPara(room, viewer), tourney: publicTourney(room, viewer), duel: publicDuel(room, viewer), language: room.language, timerSec: room.timerSec, thinkSec: THINK_SEC,
      teamCount: this.teamCountOf(room), moviesPerTeam: [5,10,15,20].includes(room.moviesPerTeam) ? room.moviesPerTeam : 5,
      punishmentOpen: !!room.punishmentOpen, punishmentReady: !!room.punishmentReady, stealTeam: this.stealTeamOf(room),
      players: room.players.map(p => ({ id: p.id, name: p.name, team: p.team, avatar: p.avatar, connected: this.isConnected(p) })),
      hostConnected: !!(room.hostLastSeen && Date.now() - room.hostLastSeen <= PRESENCE.connectedMs),
      scores: room.scores, teamScores: rankedTeamScores(room.scores, this.teamCountOf(room)), swapsLeft: room.swapsLeft,
      turnIndex: room.turnIndex, totalTurns: room.totalTurns, suddenDeath: room.suddenDeath,
      superRound: this.isSuperRound(room), currentTeam: room.phase === 'lobby' ? null : this.currentTeam(room),
      actorId: room.actorId, actorName: actor?.name || null,
      deadline: room.deadline, serverNow: Date.now(), build: '2027-01-01-lobbyfull',
      commentary: room.commentary, lastReveal: room.lastReveal,
      hintUsed: room.hintUsed,
      // Secret film ONLY for the actor's own phone. Never for host/TV or other players.
      secretFilm: isActor && room.film && ['ready', 'ready-start', 'acting', 'steal'].includes(room.phase) ? { title: room.film.title, year: room.film.year } : null,
      // Clue content ONLY for actor; others get hintUsed flag only.
      hint: isActor && room.hintUsed && room.film && ['acting', 'steal'].includes(room.phase) ? `${room.film.year} film, lead: ${room.film.hint}` : null,
      reactions: room.reactions.slice(-12),
      history: room.history.slice(-40),
      winner: room.winner, awards: room.awards, markedAwards: room.markedAwards || [], punishment: room.punishment || null,
      you: viewer.playerId ? (() => {
        const p = room.players.find(x => x.id === viewer.playerId);
        return p ? { id: p.id, name: p.name, team: p.team, avatar: p.avatar || null, connected: this.isConnected(p) } : null;
      })() : null,
      isHost: !!viewer.host,
    };
  }

  // Persistent party: finished -> lobby same room/players, optional game switch.
  restartToLobby(room, gameType) {
    this.normalizeRoom(room);
    if (ALL_GAME_TYPES.includes(gameType)) room.gameType = gameType;
    const tc = this.teamCountOf(room);
    room.phase = 'lobby'; room.deadline = null;
    room.scores = Array(tc).fill(0); room.swapsLeft = Array(tc).fill(1);
    room.actorCursor = Array(tc).fill(0); resetActorQueues(room);
    room.turnIndex = 0; room.totalTurns = abhinayaTotalTurns(room); room.history = []; room.winner = null; room.awards = null; room.markedAwards = []; room.lobbyScoreAdjust = Array(tc).fill(0); room.punishment = null; room.punishmentOpen = false; room.punishmentReady = false;
    room.suddenDeath = false; room.sdTeams = []; room.sdIndex = 0; room.currentTeamIdx = 0;
    room.actorId = null; room.film = null;
    room.players.forEach(pl => pl.stats = { actedCorrect: 0, passes: 0, steals: 0, stickers: 0 });
    this.prunePresence(room);
  }

  getRoom(body) {
    return this.rooms[String(body.code || '').toUpperCase().trim()] || null;
  }

  async fetch(request) {
    const url = new URL(request.url);
    let body = {};
    try { body = await request.json(); } catch { body = {}; }
    body._geo = cleanGeo(request.cf); // Cloudflare geo, not client-supplied
    this.touchFromBody(url.pathname, body);
    this.processDeadlines();
    let res;
    try {
      res = this.handle(url.pathname, body);
    } catch (e) {
      res = json({ error: 'Server error' }, 500);
    }
    await this.save();
    return res;
  }

  handle(path, body) {
    if (path === '/health') return json({ ok: true, rooms: Object.keys(this.rooms).length });

    if (path === '/api/visit') {
      const vid = String(body.visitorId || '');
      this.syncVisitBases();
      // Every new page visit counts (client pings once per page load), so
      // total + today both increase dynamically in the admin dashboard.
      if (/^[A-Za-z0-9_-]{8,64}$/.test(vid)) {
        this.visits++;
        this.visitsToday++;
        this.upsertDemographics(body);
      }
      return json(this.visitTotals());
    }

    if (path === '/api/demographics') {
      // Optional age/gender self-select (home/join), never forced.
      return json({ ok: this.upsertDemographics(body) });
    }

    if (path === '/api/bug') {
      const text = String(body.text || '').trim().slice(0, 500);
      if (text.length < 3) return json({ error: 'Bug enthaannu ezhuthu bhai!' }, 400);
      this.bugs.unshift({ id: rand(6), at: Date.now(), text,
        name: String(body.name || '').trim().slice(0, 30),
        code: String(body.code || '').toUpperCase().slice(0, 4),
        gameType: String(body.gameType || '').slice(0, 20) });
      this.bugs = this.bugs.slice(0, 200);
      return json({ ok: true });
    }

    if (path === '/api/owner') {
      const pin = String(body.pin || '');
      if (Date.now() < this.ownerLockUntil)
        return json({ error: 'Kurachu kazhinju try cheyyu bhai.' }, 429);
      const hashPin = (salt, p) => { let h = 5381;
        const s = salt + ':' + p;
        for (let i = 0; i < 5000; i++)
          for (let j = 0; j < s.length; j++) h = ((h * 33) ^ s.charCodeAt(j)) >>> 0;
        return h.toString(16); };
      if (!this.ownerPin) {
        if (pin.length < 4) return json({ error: '4+ character PIN idu bhai.' }, 400);
        const salt = rand(8);
        this.ownerPin = { salt, hash: hashPin(salt, pin) };
      } else if (hashPin(this.ownerPin.salt, pin) !== this.ownerPin.hash) {
        if (++this.ownerFails >= 5) { this.ownerLockUntil = Date.now() + 60000; this.ownerFails = 0; }
        return json({ error: 'PIN thettaanu bhai.' }, 401);
      }
      this.ownerFails = 0;
      if (body.action === 'deleteBug')
        this.bugs = this.bugs.filter(b => b.id !== body.id);
      if (body.action === 'clearBugs') this.bugs = [];
      const now = Date.now();
      // Active live games mathram: lobby/finished/stale rooms dashboard-il illa.
      const rooms = Object.values(this.rooms).map(r => ({
        code: r.code, gameType: r.gameType || 'keri', phase: r.phase,
        players: r.players.map(p => p.name),
        connected: r.players.filter(p => this.isConnected(p, now)).length,
        hostConnected: !!(r.hostLastSeen && now - r.hostLastSeen <= PRESENCE.connectedMs),
        created: r.created, durationMs: Math.max(0, now - (r.created || now)), lastActivity: this.roomLastActivity(r),
        hostLocation: geoLabel(r.hostGeo),
        playerLocations: r.players.filter(p => p.geo)
          .map(p => ({ name: p.name, location: geoLabel(p.geo) })),
        locations: [...new Set([geoLabel(r.hostGeo),
          ...r.players.map(p => geoLabel(p.geo))].filter(Boolean))],
      })).filter(r => r.phase !== 'lobby' && !r.phase.includes('finished')
          && (r.hostConnected || r.connected > 0 || now - r.lastActivity < 120000))
        .sort((a, b) => b.lastActivity - a.lastActivity);
      return json({ ...this.visitTotals(), ...this.gamesPlayedStats(), demographics: this.demographicStats(), rooms,
        liveGames: rooms.length,
        totalPlayers: rooms.reduce((n, r) => n + r.players.length, 0),
        connectedPlayers: rooms.reduce((n, r) => n + r.connected, 0),
        bugs: this.bugs });
    }

    if (path === '/api/create') {
      let code; do { code = code4(); } while (this.rooms[code]);
      const room = {
        code, hostToken: rand(8), created: Date.now(), hostLastSeen: Date.now(), lastActivity: Date.now(), reconnect: {},
        players: [],
        phase: 'lobby',
        language: 'malayalam', timerSec: 90, teamCount: 2, moviesPerTeam: 5, punishmentOpen: false, punishmentReady: false,
        scores: [0, 0], swapsLeft: [1, 1],
        turnIndex: 0, totalTurns: 10, suddenDeath: false, sdTeams: [], sdIndex: 0, currentTeamIdx: 0,
        actorId: null, film: null, hintUsed: false, deadline: null,
        commentary: 'Keri vaada makkale!', lastReveal: null,
        reactions: [], reactionSeq: 0, history: [], usedFilms: [], filmDeck: [], filmDeckLang: null, punishDecks: {}, winner: null, awards: null, markedAwards: [], awardSeq: 0, lobbyScoreAdjust: [0, 0],
        actorCursor: [0, 0], punishment: null, gameType: 'keri', imposter: { category:'mixed', rounds:3, imposterCount:1, scores:{}, usedWords:[], order:[], imposterIds:[], votes:{}, round:0, clueIndex:0 }, mini: { rounds:5, scores:{}, used:[], deckByGame:{}, currentSetByGame:{}, lastSetByGame:{}, votes:{}, round:0, actorIndex:0 }, whispers: { drawSec:60, scores:{}, chains:[], order:[], usedPrompts:[], submissions:{}, step:0, totalSteps:0, revealChain:0, revealStep:0 }, peru: { rounds:5, timerSec:60, scores:{}, answers:{}, submitted:{}, letterDeck:[], round:0, letter:null, reveal:null, review:null },
      };
      if (ALL_GAME_TYPES.includes(body.gameType)) room.gameType=body.gameType;
      room.hostGeo = cleanGeo(body._geo);
      this.rooms[code] = room;
      return json({ code: room.code, hostToken: room.hostToken });
    }

    if (path === '/api/rejoin-lookup') {
      const room = this.getRoom(body);
      if (!room) return json({ error: 'Room kittiyilla. Code check cheyyu!' }, 404);
      this.normalizeRoom(room);
      return json(rejoinLookup(room));
    }

    if (path === '/api/join') {
      const room = this.getRoom(body);
      if (!room) return json({ error: 'Room kittiyilla. Code check cheyyu!' }, 404);
      this.normalizeRoom(room);
      const started = room.phase !== 'lobby';
      const hasName = !!String(body.name || '').trim();
      // Session reconnect (screen off / reload / lobby avatar heal):
      // stored playerId restores the same player/team, even mid-game.
      if (body.playerId && (!hasName || !started)) {
        const existing = room.players.find(p => p.id === body.playerId);
        if (existing) {
          const av = sanitizeAvatar(body.avatar);
          if (av) existing.avatar = av;
          if (cleanGeo(body._geo)) existing.geo = cleanGeo(body._geo);
          this.touchPlayer(room, existing.id);
          return json({ code: room.code, playerId: existing.id, name: existing.name, team: existing.team, reconnected: true });
        }
        const snap = room.reconnect[body.playerId];
        if (snap && !snap.kicked && Date.now() - snap.removedAt <= PRESENCE.reconnectMs) {
          if (room.players.length >= 20) return json({ error: 'Room full aanu!' }, 409);
          const player = restoreSnapshotPlayer(room, body.playerId, snap);
          if (cleanGeo(body._geo)) player.geo = cleanGeo(body._geo);
          return json({ code: room.code, playerId: player.id, name: player.name, team: player.team, reconnected: true, restored: true });
        }
        if (snap) delete room.reconnect[body.playerId];
      }
      if (!hasName) return json({ error: 'Aadyam ninte peru adikku bhai!' }, 400);
      if (started) {
        // ONLY the exited player: unique room code + same peru + same
        // character/avatar. Wrong peru/character, new late join: blocked.
        const match = findSnapshotMatch(room, body.name, body.avatar);
        if (match) {
          if (room.players.length >= 20) return json({ error: 'Room full aanu!' }, 409);
          const player = restoreSnapshotPlayer(room, match.pid, match.snap);
          if (cleanGeo(body._geo)) player.geo = cleanGeo(body._geo);
          return json({ code: room.code, playerId: player.id, name: player.name, team: player.team, reconnected: true, restored: true });
        }
        // In-room peru+character vechu vere aalkku kayaran pattilla.
        return json({ error: 'Rejoin pattilla bhai: exited player-inte same peru + same character mathram. Unique code adichu character nokku!' }, 409);
      }
      // Lobby: exact exited match restores, allenkil normal new join.
      const match = findSnapshotMatch(room, body.name, body.avatar);
      if (match) {
        if (room.players.length >= 20) return json({ error: 'Room full aanu!' }, 409);
        const player = restoreSnapshotPlayer(room, match.pid, match.snap);
          if (cleanGeo(body._geo)) player.geo = cleanGeo(body._geo);
        return json({ code: room.code, playerId: player.id, name: player.name, team: player.team, reconnected: true, restored: true });
      }
      if (room.players.length >= 20) return json({ error: 'Room full aanu!' }, 409);
      const avatar = sanitizeAvatar(body.avatar);
      const player = {
        id: rand(8), name: joinPlayerName(room, body, avatar), team: this.smallestTeam(room),
        avatar, lastSeen: Date.now(), geo: cleanGeo(body._geo),
        stats: { actedCorrect: 0, passes: 0, steals: 0, stickers: 0 },
      };
      room.players.push(player); room.lastActivity = Date.now();
      return json({ code: room.code, playerId: player.id, name: player.name, team: player.team });
    }

    if (path === '/api/leave') {
      const room = this.getRoom(body);
      if (!room) return json({ ok: true, removed: false }); // idempotent
      // Kadakk Purathu (host): room close cheyyum, host home pokum,
      // players poll-il Room illa kandu home pokum.
      if (!body.playerId && body.hostToken && body.hostToken === room.hostToken) {
        delete this.rooms[room.code];
        return json({ ok: true, host: true, removed: true, closed: true });
      }
      const removed = body.playerId ? this.removePlayer(room, body.playerId) : false;
      return json({ ok: true, removed });
    }

    if (path === '/api/state') {
      const room = this.getRoom(body);
      if (!room) return json({ error: 'Room illa' }, 404);
      const host = body.hostToken && body.hostToken === room.hostToken;
      return json(this.publicState(room, { host, playerId: body.playerId }));
    }

    if (path === '/api/host') {
      const room = this.getRoom(body);
      if (!room || body.hostToken !== room.hostToken) return json({ error: 'Host alla' }, 403);
      const a = body.action;
      if (a === 'settings' && room.phase === 'lobby') {
        this.normalizeRoom(room);
        if (['malayalam', 'tamil', 'hindi', 'english', 'mixed'].includes(body.language)) room.language = body.language;
        if ([60, 90, 120].includes(body.timerSec)) room.timerSec = body.timerSec;
        if ([5, 10, 15, 20].includes(body.moviesPerTeam)) room.moviesPerTeam = body.moviesPerTeam;
        if (ALL_GAME_TYPES.includes(body.gameType)) room.gameType=body.gameType;
        { const im=normalizeImposter(room); if (IMP_CATEGORIES.includes(body.impCategory)) im.category=body.impCategory; if ([3,5].includes(body.impRounds)) im.rounds=body.impRounds; if ([1,2].includes(body.impCount)) im.imposterCount=body.impCount; if (['clue','draw'].includes(body.impVariant)) im.variant=body.impVariant; } { const mn=normalizeMini(room); if ([3,5,10].includes(body.miniRounds)) mn.rounds=body.miniRounds; } { const wh=normalizeWhispers(room); if ([45,60,90].includes(body.whDrawSec)) wh.drawSec=body.whDrawSec; } { const pr=normalizePeru(room); if ([3,5,10].includes(body.peruRounds)) pr.rounds=body.peruRounds; if ([45,60,90].includes(body.peruTimerSec)) pr.timerSec=body.peruTimerSec; } { const pv=normalizeProve(room); if ([5,10].includes(body.proveRounds)) pv.rounds=body.proveRounds; } { const pa=normalizePara(room); if ([5,10].includes(body.paraTurns)) pa.turnsPerTeam=body.paraTurns; } { const du=normalizeDuel(room); if ([5,10].includes(body.duelRounds)) du.roundsSetting=body.duelRounds; }
        room.totalTurns = abhinayaTotalTurns(room);
        if ([2, 3, 4].includes(body.teamCount) && body.teamCount !== room.teamCount) {
          room.teamCount = body.teamCount;
          this.normalizeRoom(room);
          this.balanceTeams(room); resetActorQueues(room);
        }
        room.totalTurns = abhinayaTotalTurns(room);
      } else if (a === 'shuffle' && room.phase === 'lobby') {
        this.balanceTeams(room); resetActorQueues(room);
      } else if (a === 'start' && room.phase === 'lobby') {
        this.normalizeRoom(room);
        if (MINI_GAMES.includes(room.gameType)) { const err=startMini(room); if (err) return json({ error: err }, 400); this.countGamePlayed(room); return json(this.publicState(room, { host: true })); }
        if (room.gameType === 'imposter') { const err=startImposter(room); if (err) return json({ error: err }, 400); this.countGamePlayed(room); return json(this.publicState(room, { host: true })); }
        if (room.gameType === 'whispers') { const err=startWhispers(room); if (err) return json({ error: err }, 400); this.countGamePlayed(room); return json(this.publicState(room, { host: true })); }
        if (room.gameType === 'peru') { const err=startPeru(room); if (err) return json({ error: err }, 400); this.countGamePlayed(room); return json(this.publicState(room, { host: true })); }
        if (room.gameType === 'wink') { const err=startWink(room); if (err) return json({ error: err }, 400); this.countGamePlayed(room); return json(this.publicState(room, { host: true })); }
        if (room.gameType === 'higher') { const err=startHigher(room); if (err) return json({ error: err }, 400); this.countGamePlayed(room); return json(this.publicState(room, { host: true })); }
        if (room.gameType === 'prove') { const err=startProve(room); if (err) return json({ error: err }, 400); this.countGamePlayed(room); return json(this.publicState(room, { host: true })); }
        if (room.gameType === 'para') { const err=startPara(room); if (err) return json({ error: err }, 400); this.countGamePlayed(room); return json(this.publicState(room, { host: true })); }
        if (room.gameType === 'tournament') { const err=startTourney(room); if (err) return json({ error: err }, 400); this.countGamePlayed(room); return json(this.publicState(room, { host: true })); }
        if (room.gameType === 'duel') { const err=startDuel(room); if (err) return json({ error: err }, 400); this.countGamePlayed(room); return json(this.publicState(room, { host: true })); }
        const tc = this.teamCountOf(room);
        if (room.players.length < tc * 2) return json({ error: `Minimum ${tc * 2} players venam (${tc} teams)!` }, 400);
        if ([...Array(tc).keys()].some(t => this.teamPlayers(room, t).length < 2)) this.balanceTeams(room);
        room.turnIndex = 0; room.totalTurns = abhinayaTotalTurns(room);
        room.punishment = null; room.punishmentOpen = false; room.punishmentReady = false;
        room.scores = Array(tc).fill(0); room.swapsLeft = Array(tc).fill(1);
        room.actorCursor = Array(tc).fill(0); resetActorQueues(room);
        room.history = []; room.suddenDeath = false; room.sdTeams = []; room.sdIndex = 0;
        room.winner = null; room.awards = null;
        // Lobby-marked award bonuses survive the score reset (player's current team).
        for (const ma of (room.markedAwards || [])) { const mp = room.players.find(x => x.id === ma.playerId); if (mp && ma.points) room.scores[mp.team] += ma.points; }
        for (let t = 0; t < tc; t++) room.scores[t] = Math.max(0, room.scores[t] + ((room.lobbyScoreAdjust || [])[t] || 0));
        room.lobbyScoreAdjust = Array(tc).fill(0);
        this.setupTurn(room);
        this.countGamePlayed(room);
      } else if (a === 'next' && room.phase === 'reveal') {
        this.advance(room);
      } else if (a === 'restart' && room.phase !== 'lobby') {
        // Topbar Vere Game: game nadakkumbozhum same room/players lobby shelf.
        this.restartToLobby(room);
      } else if (a === 'winnerNext' && room.phase === 'finished') {
        room.punishmentOpen = true;
      } else if (a === 'punishmentReady' && room.phase === 'finished' && room.punishmentOpen) {
        room.punishmentReady = true;
      } else if (a === 'punishmentSelect' && ['finished','imp-finished','mini-finished','wh-finished','peru-finished','wink-finished','higher-finished','prove-finished','para-finished','tourney-finished','duel-finished'].includes(room.phase) && room.punishmentOpen && room.punishmentReady) {
        selectPunishment(room, body);
      } else if (a === 'punishmentSpin' && ['finished','imp-finished','mini-finished','wh-finished','peru-finished','wink-finished','higher-finished','prove-finished','para-finished','tourney-finished','duel-finished'].includes(room.phase) && room.punishmentOpen && room.punishmentReady) {
        spinPunishment(room, body);
      } else if (a === 'punishmentBack' && ['finished','imp-finished','mini-finished','wh-finished','peru-finished','wink-finished','higher-finished','prove-finished','para-finished','tourney-finished','duel-finished'].includes(room.phase) && room.punishmentOpen && room.punishmentReady) {
        backPunishment(room);
      } else if (a === 'punishmentConsent' && ['finished','imp-finished','mini-finished','wh-finished','peru-finished','wink-finished','higher-finished','prove-finished','para-finished','tourney-finished','duel-finished'].includes(room.phase) && room.punishmentOpen && room.punishmentReady) {
        consentPunishment(room);
      } else if (a === 'punishmentNext' && ['finished','imp-finished','mini-finished','wh-finished','peru-finished','wink-finished','higher-finished','prove-finished','para-finished','tourney-finished','duel-finished'].includes(room.phase) && room.punishmentOpen && room.punishmentReady) {
        nextPunishment(room);
      } else if (a === 'miniNext' && room.phase === 'mini-reveal') {
        miniNextRound(room);
      } else if (a === 'miniReveal' && room.phase === 'mini-question') {
        miniReveal(room);
      } else if (a === 'whNext' && room.phase === 'wh-reveal') {
        whRevealNext(room);
      } else if (a === 'whSkip' && room.phase === 'wh-play') {
        whAdvanceStep(room);
      } else if (a === 'peruNext' && room.phase === 'peru-reveal') {
        peruNextRound(room);
      } else if ((a === 'peruReview' || a === 'peruReveal') && room.phase === 'peru-play') {
        peruStartReview(room);
      } else if (a === 'peruAccept' && room.phase === 'peru-review') {
        peruAccept(room, body.playerId, body.cat, body.accepted);
      } else if (a === 'peruSplit' && room.phase === 'peru-review') {
        peruSplit(room, body.playerId, body.cat);
      } else if (a === 'peruAcceptAll' && room.phase === 'peru-review') {
        peruAcceptAll(room);
      } else if (a === 'peruResults' && room.phase === 'peru-review') {
        peruResults(room);
      } else if (a === 'peruCancel' && room.phase === 'peru-reveal') {
        peruCancel(room, body.playerId, body.cat);
      } else if (a === 'proveToggle' && room.phase === 'prove-review') {
        proveToggle(room, null, body.index, true);
      } else if (a === 'proveResults' && room.phase === 'prove-review') {
        proveResults(room);
      } else if (a === 'tourneyStartMatch') {
        tourneyStartMatch(room);
      } else if (a === 'tourneyNext') {
        tourneyNext(room);
      } else if (a === 'tourneyJudge') {
        tourneyJudge(room, body.winnerId);
      } else if (a === 'duelStart') {
        duelStartPlay(room);
      } else if (a === 'duelNext') {
        duelNext(room);
      } else if (a === 'duelJudge') {
        duelJudge(room, body.winnerId);
      } else if (a === 'paraCorrect') {
        paraMark(room, null, 'correct', true);
      } else if (a === 'paraPass') {
        paraMark(room, null, 'pass', true);
      } else if (a === 'paraSkip') {
        paraMark(room, null, 'skip', true);
      } else if (a === 'impDiscuss' && room.phase === 'imp-draw') {
        impDrawToVoting(room);
      } else if (a === 'impDiscuss' && room.phase === 'imp-clue') {
        const im=normalizeImposter(room); im.clueIndex=im.order.length; impAdvanceClue(room);
      } else if (a === 'impVoting' && ['imp-discuss','imp-clue','imp-draw'].includes(room.phase)) {
        impToVoting(room);
      } else if (a === 'impReveal' && room.phase === 'imp-vote') {
        impReveal(room);
      } else if (a === 'impNext' && room.phase === 'imp-reveal') {
        impNextRound(room);
      } else if (a === 'impRestart' && ['imp-finished','imp-reveal','imp-clue','imp-draw','imp-discuss','imp-vote','imp-guess'].includes(room.phase)) {
        room.phase='lobby'; room.deadline=null; const im=normalizeImposter(room); im.round=0; im.clueRound=1; im.history=[]; im.votes={}; im.powers={}; im.reveal=null;
      } else if (a === 'awardMark') {
        // Host can mark an award anytime: lobby, game, or winner screen.
        markAward(room, body);
      } else if (a === 'scoreAdjust') {
        // Host manual point correction (missed point add/subtract).
        scoreAdjust(room, body);
      } else if (a === 'kick' && room.phase === 'lobby') {
        this.removePlayer(room, body.playerId, { kicked: true });
      }
      return json(this.publicState(room, { host: true }));
    }

    if (path === '/api/act') {
      const room = this.getRoom(body);
      if (!room) return json({ error: 'Room illa' }, 404);
      const player = room.players.find(p => p.id === body.playerId);
      if (!player) return json({ error: 'Player alla' }, 403);
      const isActor = player.id === room.actorId;
      const team = this.currentTeam(room);
      const mult = this.isSuperRound(room) ? 2 : 1;
      const a = body.action;

      if (a === 'chooseGame' || a === 'vereGame' || a === 'restartGame') {
        // Phone-il ninnu thanne game maattam: same room, same player,
        // code/peru/avatar veendum venda. Lobby-il direct switch,
        // game nadakkumbo/finished-il lobbyilekku restart + switch (topbar Vere Game).
        if (room.phase === 'lobby') {
          if (ALL_GAME_TYPES.includes(body.gameType)) room.gameType = body.gameType;
        } else this.restartToLobby(room, body.gameType);
      } else if (a === 'impVariant' && room.phase === 'lobby' && room.gameType === 'imposter'
          && ['clue','draw'].includes(body.variant)) {
        // Player waiting screen-il ninnu variant choose cheyyam (NEBIN):
        // tap cheythaal room variant ellarkkum (TV + ella phones) maarum.
        // Lobby-il mathram; game thudangiyaal maattan pattilla.
        normalizeImposter(room).variant = body.variant;
      } else if (a === 'tourneyAnswer') {
        tourneyAnswer(room, player, body.value);
      } else if (a === 'duelBet') {
        duelBet(room, player, body.targetId, body.amount);
      } else if (a === 'duelAnswer') {
        duelAnswer(room, player, body.value);
      } else if (a === 'proveBid') {
        proveBid(room, player, body.count);
      } else if (a === 'proveChallenge') {
        proveChallenge(room, player, body.targetId);
      } else if (a === 'proveAdd') {
        proveAdd(room, player, body.item);
      } else if (a === 'proveDone') {
        proveDone(room, player);
      } else if (a === 'proveToggle') {
        proveToggle(room, player, body.index, false);
      } else if (a === 'paraBegin') {
        paraBegin(room, player);
      } else if (a === 'paraCorrect') {
        paraMark(room, player, 'correct', false);
      } else if (a === 'paraPass') {
        paraMark(room, player, 'pass', false);
      } else if (a === 'paraSkip') {
        paraMark(room, player, 'skip', false);
      } else if (a === 'paraDraw') {
        paraDraw(room, player, body.strokes, body.clear);
      } else if (a === 'higherGuess') {
        higherGuess(room, player, body.choice);
      } else if (a === 'winkDie') {
        winkDie(room, player);
      } else if (a === 'winkGuess') {
        winkGuess(room, player, body.targetId);
      } else if (a === 'peruDraft') {
        peruDraft(room, player, body);
      } else if (a === 'peruSubmit') {
        peruSubmit(room, player, body.answers);
      } else if (a === 'peruNext' && room.phase === 'peru-reveal') {
        peruNextRound(room);
      } else if (a === 'whSubmit') {
        whSubmit(room, player, body);
      } else if (a === 'whDraft') {
        whDraftSave(room, player, body);
      } else if (a === 'whNext' && room.phase === 'wh-reveal') {
        whRevealNext(room);
      } else if (a === 'miniAnswer') {
        miniAnswer(room, player, body.choice);
      } else if (a === 'miniNext' && room.phase === 'mini-reveal') {
        miniNextRound(room);
      } else if (a === 'impClueDone' && room.phase === 'imp-clue' && impCurrentClueId(room) === player.id) {
        impAdvanceClue(room);
      } else if (a === 'impDraw') {
        impDrawSubmit(room, player, body.strokes);
      } else if (a === 'impDrawDraft') {
        impDrawDraft(room, player, body.strokes, body.clear);
      } else if (a === 'impPower') {
        impPower(room, player, body.power);
      } else if (a === 'impVote' && room.phase === 'imp-vote') {
        const target=room.players.find(x=>x.id===body.targetId);
        if (target && target.id!==player.id) {
          normalizeImposter(room).votes[player.id]=target.id;
          if (room.players.every(x=>normalizeImposter(room).votes[x.id])) impReveal(room);
        }
      } else if (a === 'impGuess' && room.phase === 'imp-guess') {
        impGuess(room, player, body.word);
      } else if (a === 'impNext' && room.phase === 'imp-reveal') {
        impNextRound(room);
      } else if (a === 'punishmentNext' && ['finished','imp-finished','mini-finished','wh-finished','peru-finished','wink-finished','higher-finished','prove-finished','para-finished','tourney-finished','duel-finished'].includes(room.phase) && room.punishmentOpen && room.punishmentReady) {
        // Current losing player can tap Adutha aal on their own phone;
        // host can also advance from TV via /api/host. Nobody else can.
        const pun = ensurePunishment(room);
        const cur = pun && !pun.done ? pun.queue[pun.currentIndex] : null;
        if (cur && cur.playerId === player.id) nextPunishment(room);
      } else if (a === 'reaction') {
        const text = String(body.text || '').slice(0, 60);
        if (text) {
          room.reactions.push({ id: ++room.reactionSeq, name: player.name, text, at: Date.now() });
          player.stats.stickers++;
        }
      } else if (a === 'begin' && isActor && ['ready', 'ready-start'].includes(room.phase)) {
        room.phase = 'acting'; room.actorWaitUntil = null;
        room.deadline = Date.now() + room.timerSec * 1000;
        room.commentary = 'Abhinayam thudangi! Guess cheyyu makkale!';
      } else if (a === 'swap' && isActor && ['ready', 'ready-start', 'acting'].includes(room.phase)) {
        if (room.swapsLeft[team] > 0) {
          room.swapsLeft[team]--;
          room.film = this.drawFilm(room);
          room.hintUsed = false;
          room.commentary = pick(COMMENTARY.swap);
          room.actorWaitUntil = null;
          if (room.phase === 'ready-start') room.phase = 'ready'; // swap while waiting: fresh think
          room.deadline = Date.now() + (room.phase === 'acting' ? room.timerSec : THINK_SEC) * 1000; // swap: new film, fresh max-20s think
        }
      } else if (a === 'hint' && isActor && room.phase === 'acting' && !room.hintUsed) {
        room.hintUsed = true;
        room.commentary = 'Clue eduthu (-3)';
      } else if (a === 'correct' && isActor && room.phase === 'acting') {
        const pts = Math.max(1, (10 - (room.hintUsed ? 3 : 0)) * mult);
        room.scores[team] += pts;
        player.stats.actedCorrect++;
        room.commentary = pick(COMMENTARY.correct);
        this.endTurn(room, 'correct', team, pts);
      } else if (a === 'pass' && isActor && room.phase === 'acting') {
        const beforePass = room.scores[team];
        room.scores[team] = Math.max(0, room.scores[team] - 2);
        player.stats.passes++;
        room.commentary = pick(COMMENTARY.pass);
        this.endTurn(room, 'pass', team, room.scores[team] - beforePass);
      } else if ((a === 'stealCorrect' || a === 'stealFail') && room.phase === 'steal') {
        const stealTeam = this.stealTeamOf(room);
        if (isActor || player.team === stealTeam) {
          if (a === 'stealCorrect') {
            const pts = 5 * mult;
            room.scores[stealTeam] += pts;
            const sp = room.players.find(p => p.team === stealTeam);
            if (sp) sp.stats.steals++;
            room.commentary = pick(COMMENTARY.steal);
            this.endTurn(room, 'steal', stealTeam, pts);
          } else {
            room.commentary = pick(COMMENTARY.wrong);
            this.endTurn(room, 'timeout', null, 0);
          }
        }
      }
      return json(this.publicState(room, { playerId: player.id }));
    }

    return json({ error: 'Not found' }, 404);
  }
}

const STATIC = {
  '/': [INDEX_HTML, 'text/html; charset=utf-8'],
  '/index.html': [INDEX_HTML, 'text/html; charset=utf-8'],
  '/manifest.webmanifest': [MANIFEST, 'application/manifest+json'],
  '/admin.webmanifest': [ADMIN_MANIFEST, 'application/manifest+json'],
  '/admin-icon-180.png': [ADMIN_ICON_180, 'image/png'],
  '/admin-icon-512.png': [ADMIN_ICON_512, 'image/png'],
  '/icon.svg': [ICON_SVG, 'image/svg+xml'],
  '/icon-180.png': [ICON_180, 'image/png'],
  '/icon-512.png': [ICON_512, 'image/png'],
  '/keri-vaada-open.mp3': [OPEN_MP3, 'audio/mpeg'],
  '/keri-vaada-start.mp3': [START_MP3, 'audio/mpeg'],
  '/keri-vaada-winner.mp3': [WINNER_MP3, 'audio/mpeg'],
  '/keri-vaada-lofi.mp3': [LOFI_MP3, 'audio/mpeg'],
  '/avatars-new.webp': [AVATARS_NEW, 'image/webp'],
  '/kerala-bg.webp': [KERALA_BG, 'image/webp'],
  '/game-icons/keri.webp': [GAME_ICON_KERI, 'image/webp'],
  '/game-icons/imposter.webp': [GAME_ICON_IMPOSTER, 'image/webp'],
  '/game-icons/dialogue.webp': [GAME_ICON_DIALOGUE, 'image/webp'],
    '/game-icons/whispers.webp': [GAME_ICON_WHISPERS, 'image/webp'],
  '/game-icons/peru.webp': [GAME_ICON_PERU, 'image/webp'],
  '/game-icons/wink.webp': [GAME_ICON_WINK, 'image/webp'],
  '/game-icons/higher.webp': [GAME_ICON_HIGHER, 'image/webp'],
  '/game-icons/prove.webp': [GAME_ICON_PROVE, 'image/webp'],
  '/game-icons/para.webp': [GAME_ICON_PARA, 'image/webp'],
  '/game-icons/tournament.webp': [GAME_ICON_TOURNAMENT, 'image/webp'],
  '/game-icons/duel.webp': [GAME_ICON_DUEL, 'image/webp'],
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname === '/health') {
      const id = env.GAME.idFromName('global');
      return env.GAME.get(id).fetch(request);
    }
    const isAdmin = url.pathname === '/admin' || url.searchParams.has('owner');
    let asset = STATIC[url.pathname] || STATIC['/']; // SPA fallback, as before
    if (isAdmin) {
      // Admin shortcut gets its own manifest (start_url /admin), icon and
      // title, so home-screen share opens the dashboard, not game login.
      const html = INDEX_HTML
        .replace('<title>Keri Vaada Makkale</title>', '<title>Keri Vaada Admin</title>')
        .replace('href="/manifest.webmanifest"', 'href="/admin.webmanifest"')
        .replace('href="/icon-512.png"', 'href="/admin-icon-512.png"')
        .replace('href="/icon-180.png"', 'href="/admin-icon-180.png"')
        .replace('content="Keri Vaada">', 'content="KVM Admin">')
        .replace('content="Keri Vaada Makkale">', 'content="Keri Vaada Admin">');
      asset = [html, 'text/html; charset=utf-8'];
    }
    // HTML must never be cached: a stale phone client does not know new
    // game phases (e.g. imp-clue) and renders a blank topbar-only screen.
    const isHtml = asset[1].startsWith('text/html');
    return new Response(asset[0], {
      headers: { 'Content-Type': asset[1],
        'Cache-Control': isHtml ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600' },
    });
  },
};
