import type { Gesture } from './maxBus';
import type { GuideAction, Spot } from './tour';

/** What Max can answer, in Ghanaian Pidgin; questions can come in English or Pidgin. `show` names a tour stop he walks to, `spot` a button he lights up. */
export interface Answer {
  keys: string[];            // a leading ~ marks a common word that only counts when nothing better matches
  text: string;
  gesture: Gesture;
  show?: string;
  spot?: Spot;
  action?: GuideAction;
  only?: 'own' | 'shared';   // on the visitor's own tree, or on one that was shared with them
}

export const QUESTIONS = ['How do I add photos?', 'How do I share my tree?', 'What can I tap?', 'Show me around'];
export const SHARED_QUESTIONS = ['How do I make my own tree?', 'What is in the boxes?', 'What can I tap?', 'Show me around'];

export const ANSWERS: Answer[] = [
  { keys: ['hello', 'hi', 'hey', 'who are you', 'who you be', 'your name', 'how far', 'max', 'good morning', 'good evening'], gesture: 'wave',
    text: "Chale, how far! I be Max, I dey show people round this village. Biz me about photos, gift boxes, sharing, anaa anything wey you spy for here." },
  { keys: ['who made', 'who make', 'who built', 'who build', 'creator', 'developer', 'maxwell'], gesture: 'thumbsUp',
    text: "Maxwell Agyakwa Otsiwa build this village. He be computer science student for University of Ghana. I be ein avatar, I come from ein 3D portfolio." },
  { keys: ['what is this', 'what can i do', 'what be this', 'wetin be this', 'how e dey work', 'how does this work', 'how does it work', 'help', 'what do i do', 'how to use'], gesture: 'explain', only: 'own',
    text: "This be your own Christmas tree. Hang photos plus videos for top, put things for the boxes inside, pick your music, den send am give your people.", action: 'tour' },
  { keys: ['what is this', 'what can i do', 'what be this', 'wetin be this', 'how e dey work', 'how does this work', 'how does it work', 'help', 'what do i do', 'how to use'], gesture: 'explain', only: 'shared',
    text: "Somebro create this Christmas tree den send am give you. Tap the photos den the gift boxes, you go see what he lef give you.", action: 'tour' },
  { keys: ['tour', 'show me around', 'show me round', 'guide me', 'walkthrough', 'tutorial', 'show me how'], gesture: 'thumbsUp', action: 'tour', text: "No yawa! Follow me, I go show you round." },
  { keys: ['~photo', '~picture', '~video', 'add', 'add photos', 'upload', 'hang', 'add a video', 'put my photos', 'album', 'frame', 'polaroid'], gesture: 'explain', spot: 'add', only: 'own',
    text: "Press Add Photos, pick your photos den videos, even if dem be chaw. I go hang dem from the top come down." },
  { keys: ['delete', 'remove', 'comot', 'edit', 'caption', '~change', 'replace', 'rename', 'wrong photo'], gesture: 'explain', spot: 'edit', only: 'own',
    text: "Tap the photo, e go open. For under you go spy Replace den Delete. If you wan write something for under, change View to Edit for the controls." },
  { keys: ['share', 'send', 'link', 'qr', 'card', 'whatsapp', 'invite', 'give'], gesture: 'explain', spot: 'share', only: 'own',
    text: "Press Share. I go pack your photos, songs den gifts, then you go get link plus QR code card wey you go send. If you change the tree later, share am again." },
  { keys: ['make my own', 'own tree', 'create', 'make a tree', 'my tree', 'share', 'send'], gesture: 'thumbsUp', spot: 'own', only: 'shared',
    text: "Press Create your own tree. E be empty wey you go start, den you no go bia anything." },
  { keys: ['box', 'gift', 'present', 'boxes', 'inside', 'note', 'message', 'fill'], gesture: 'explain', show: 'boxes', only: 'own',
    text: "Tap any box for the tree under, e go open. Put gift, message, plus photo anaa video inside. If you spy golden heart for box top, something dey inside." },
  { keys: ['box', 'gift', 'present', 'boxes', 'inside', 'note', 'message'], gesture: 'explain', show: 'boxes', only: 'shared',
    text: "Spy the boxes wey get golden heart. Something dey inside give you. Tap one, e go open." },
  { keys: ['music', 'song', 'playlist', 'mp3', 'sound'], gesture: 'explain', spot: 'music',
    text: "The music button go open the playlist. You fit play, pause den skip for there. For your own tree, you fit add your own songs, 20 megabytes each. If you share the tree, dem go follow." },
  { keys: ['hand', 'gesture', 'webcam', 'camera', 'fist', 'palm', 'peace', 'explode'], gesture: 'explain', spot: 'hand',
    text: "Press Hand, den allow the camera. Move your hand, the tree go turn. Open your palm, you go go close. Do peace sign, everything go scatter. Close your fist, everything go come back." },
  { keys: ['turn', 'rotate', 'zoom', 'move', 'drag', 'look around', 'mouse', 'pinch'], gesture: 'explain',
    text: "Drag am, the tree go turn. Scroll anaa pinch if you wan go close. Tap photo, you go fly reach there." },
  { keys: ['record', 'record a video', '~video', 'download video', 'download a video', 'save a video', 'save video', 'film', 'cinematic'], gesture: 'explain', spot: 'video',
    text: "Spy Video for the controls. You fit save the tree as e dey turn, anaa cinematic tour of your photos." },
  { keys: ['screenshot', 'image', 'save picture', 'save a picture', 'take a picture', 'download', 'png'], gesture: 'explain', spot: 'image', text: "Press Image, then picture of your tree go save for your phone anaa your computer top." },
  { keys: ['~tap', '~click', 'what can i tap', 'secret', 'surprise', 'hidden', 'interactive', 'elves', 'elf', 'house', 'village', 'bakery', 'stable'], gesture: 'interact', show: 'village',
    text: "Chaw things! Tap the elves, the train, Jack Frost, the letter box, the sleigh den the gift boxes. You fit sanso tap me." },
  { keys: ['santa', 'sleigh', 'reindeer', 'rudolph', 'fly', 'launch', 'jingle bells'], gesture: 'thumbsUp', show: 'santa', action: 'santa',
    text: "Press Launch Santa, anaa tap ein sleigh. He go fly round the tree three times plus \"Jingle Bells\", den he go land for the same place." },
  { keys: ['firework', 'rocket', 'explosion', 'bang', 'new year'], gesture: 'cheer', action: 'fireworks', text: "Chale, fireworks dey bee me waa! Press Fireworks. E go last eighteen seconds, den the end part be hot." },
  { keys: ['train', 'whistle', 'track'], gesture: 'thumbsUp', show: 'train', text: "The train dey go round the tree, e no dey shun. Tap am, e go whistle den run waa." },
  { keys: ['jack', 'frost', 'jack frost', 'pond', 'ice', 'skate', 'skating'], gesture: 'explain', show: 'frost', text: "Jack Frost be painter from old time stories. He get bucket of frost plus one big brush. Tap am, he go paint." },
  { keys: ['letter', 'letters', 'letter box', 'post', 'mail', 'wish', 'north pole'], gesture: 'explain', show: 'letters', text: "The red letter box be for your wishes. Tap am, golden letters go fly go North Pole." },
  { keys: ['privacy', 'private', 'safe', 'who can see', 'see', 'see my photos', 'stored', 'saved', 'data', 'lose', 'refresh', 'secure'], gesture: 'nod', only: 'own',
    text: "If you no share am yet, your photos, songs den gifts dey this browser inside per. You fit refresh, dem still dey. If you press Share, dem go upload, den anybro wey get the link fit open the tree." },
  { keys: ['free', 'cost', 'pay', 'price', 'money', 'account', 'sign up'], gesture: 'nod', text: "E be free. You no for bia anything, den you no need account." },
  { keys: ['install', 'home screen', 'app', 'phone', 'android', 'iphone', 'offline'], gesture: 'thumbsUp',
    text: "You fit put am for your phone top like app. Open your browser ein menu, den pick Install, anaa Add to Home Screen." },
  { keys: ['snow globe', 'globe', 'the globe'], gesture: 'explain', text: "Press the globe button for the controls. Write short message put for the snow globe inside, den send am give your person." },
  { keys: ['voice', 'mute', 'quiet', 'stop talking', 'loud', 'shut up'], gesture: 'nod', text: "Tap the speaker button if you no wan hear my voice. The words go still dey here." },
  { keys: ['dance', 'you fit dance', 'spin', 'turn around', 'can you dance', 'walk', 'jump'], gesture: 'cheer', text: "Spy me! I go boogie give you. You fit sanso drag me go side, I go turn." },
  { keys: ['ada', 'os quiz', 'dcit'], gesture: 'thumbsUp', text: "Ada be my paddy. She dey DCIT Prep. She mow me how to show people round." },
  { keys: ['hat', 'clothes', 'outfit', 'cold', 'shirt'], gesture: 'shrug', text: "T-shirt per for this snow inside, chale. But at least I get hat!" },
  { keys: ['merry christmas', 'happy christmas', 'happy holidays', 'happy new year', 'afehyia pa'], gesture: 'cheer', text: "Merry Christmas give you too! Afehyia pa!" },
  { keys: ['thank', 'thanks', 'great', 'awesome', 'cool', 'nice', 'love it', 'beautiful'], gesture: 'thumbsUp', text: "No yawa, chale! Enjoy the village." },
];

/** The rest of what he says. */
export const TALK = {
  greet: ["Chale, how far! What you wan biz me?", "You come back! Biz me anything about the village.", "I dey! Biz me something, anaa make we go round."],
  lost: "Chale, that one I no barb. Biz me about photos, gift boxes, music, sharing, anaa anything wey you spy for here.",
  here: ["Spy am for here!", "E dey here!", "This be am!"],
  mic: "Abeg, allow the microphone first. Anaa you fit type am for here.",
};

const SMALL = new Set('a an the to of and or is are do does i me my you your it in on for with can how what why where when this that be please would could should dey wey dem fit make abeg wan go am ein na wetin den anaa plus chale'.split(' '));
const clean = (text: string) => text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
const words = (text: string) => clean(text).split(' ').map((word) => word.replace(/(ing|es|ed|s)$/, '')).filter((word) => word && !SMALL.has(word));

/** The best answer to a question, or null when he doesn't know. Phrases count for more than single words. */
export const findAnswer = (question: string, isSharedView: boolean): Answer | null => {
  const text = ` ${clean(question)} `;
  const asked = new Set(words(question));
  let best: Answer | null = null;
  let top = 0;
  for (const answer of ANSWERS) {
    if (answer.only && (answer.only === 'shared') !== isSharedView) continue;
    let score = 0;
    for (const key of answer.keys) {
      const common = key.startsWith('~');
      const word = common ? key.slice(1) : key;
      if (word.includes(' ')) { if (text.includes(` ${word} `)) score += 3; }
      else if (asked.has(words(word)[0] ?? word)) score += common ? 0.6 : 1.2;
    }
    if (score > top) { top = score; best = answer; }
  }
  return best;
};
