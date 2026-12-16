import type { ExperimentText } from "./experiments";

/**
 * 실험 목록의 영어 문구. 열쇠는 slug, 모양은 experiments.ts 의 한국어 문구와 같다.
 * howTo 는 한국어와 같은 개수·같은 순서로 쓴다 (experiments.test.ts 가 확인).
 */
export const EXPERIMENTS_EN: Record<string, ExperimentText> = {
  "hand-tracking": {
    title: "Hand Tracking Basics",
    summary:
      "Follows all 21 hand landmarks in real time and points at 3D cards with a pinch. Checks the coordinate mapping and jitter filtering every other experiment is built on.",
    howTo: [
      "Stand 50 cm to 1 m from the camera and show your palm.",
      "Bring your thumb and index finger together and the cursor shrinks.",
      "Hover the cursor over a card and it lifts up.",
      "Press 1, 2 or 3 to switch the cursor anchor (palm, pinch, index tip) and compare them.",
    ],
  },
  "two-hand-punch": {
    title: "Two-Hand Meter",
    summary:
      "Gives each hand its own meter and measures left and right punches separately. Checks that both hands are tracked and that left and right never swap.",
    howTo: [
      "Show both hands to the camera.",
      "Check that the label next to each fist matches the real hand.",
      "Swing with alternate hands and each one is measured on its own.",
      "Press R to clear the records.",
    ],
  },
  "punch-meter": {
    title: "Punch Meter",
    summary:
      "Make a fist and swing: the speed of your hand becomes a force in newtons. This is where the numbers for Monitor Smash are tuned.",
    howTo: [
      "Make a fist to get ready.",
      "Swing quickly toward the camera or to the side.",
      "Press R to clear the records.",
    ],
  },
  "monitor-smash": {
    title: "Monitor Smash",
    summary: "Punch the monitor on screen until it breaks. The force from Punch Meter sets how much damage each hit does.",
    howTo: [
      "Stand about 1 m from the camera so your fist is in view.",
      "Aim the fist cursor at the monitor and swing: that spot cracks.",
      "The clock starts with your first punch. Either hand works.",
      "Smash it completely, then enter a nickname to join the leaderboard.",
    ],
  },
  "bean-transfer": {
    title: "Bean Transfer",
    summary:
      "Pinch beans and drop them into a bowl. Move 10 beans as fast as you can, or as many as you can in 30 seconds, to get on the leaderboard.",
    howTo: [
      "Stand 50 cm to 1 m from the camera and show your palm.",
      "Pinch your thumb and index finger and the bean under the cursor sticks to your hand.",
      "Open your fingers over the bowl to drop it in. Open them anywhere else and it falls.",
      "The clock starts the moment you pick up the first bean.",
    ],
  },
  "swipe-flip": {
    title: "Swipe & Flip",
    summary:
      "Swipe an open hand sideways to turn cards, and turn your palm over or release a pinch to flip them. Tells a deliberate swipe apart from a hand that is just moving or turning.",
    howTo: [
      "Stand 50 cm to 1 m from the camera and show an open hand.",
      "Swipe the open hand quickly to the side to turn a card. Left goes to the next card, right to the previous one.",
      "Turn from palm to the back of your hand and the card follows, then flips.",
      "Pinching your thumb and index finger and letting go also flips the card.",
      "Moves that did not count are logged with a reason on the rulers above and below the card. Press R to reset the log and the cards.",
    ],
  },
  "two-hand-zoom": {
    title: "Two-Hand Zoom",
    summary:
      "Zoom your own camera image in and out with the distance between your hands. Records the distance at which tracking gets shaky as the hands come close.",
    howTo: [
      "Stand so both hands are in view.",
      "Pinch thumb and index finger on both hands to grab the mirror.",
      "Spread them apart to zoom in and bring them together to zoom out. Open your hands to hold that zoom.",
      "Try bringing your hands close together. The distance where tracking wobbled is marked on the ruler below.",
      "Press R to reset the records and the zoom.",
    ],
  },
  "air-draw": {
    title: "Air Draw",
    wip: "Work in progress",
    summary:
      "Point your index finger and draw lines in the air. Rest your fingertip on a swatch in the palette at the top to pick a color. Draw with both hands, undo, and save as PNG.",
    howTo: [
      "Stand 50 cm to 1 m from the camera and show your hand.",
      "Raise only your index finger and a line follows the tip. Make a fist to stop.",
      "Rest your index tip on a palette swatch and a ring fills up to pick that color or the eraser. A quick poke picks it right away.",
      "Clear all needs a longer hold (or two pokes).",
      "For undo and save, rest on the swatches at the right end of the palette or press Z or S. To repeat, move off the swatch and come back.",
      "On a phone, turn it sideways so your hands fit in view.",
    ],
  },
  "masterpiece-puzzle": {
    title: "Masterpiece Puzzle",
    summary:
      "Pinch pieces to solve a jigsaw of a famous painting. The painting is random every round; pick a piece count and race the clock for the leaderboard.",
    howTo: [
      "Stand 50 cm to 1 m from the camera and show your palm.",
      "Pinch your thumb and index finger and the piece under the cursor sticks to your hand.",
      "Open your fingers near its faint outline and it snaps into place.",
      "The clock starts the moment you pick up the first piece. You can hold one piece in each hand.",
    ],
  },
  "air-sculptor": {
    title: "Air Sculptor",
    summary:
      "A 3D studio where you shape clay in midair with both hands. Cup the clay spinning on the wheel: closing your hands squeezes it, opening them lets it swell. Tilt your wrist to look around the piece, then save it as a GLB file.",
    howTo: [
      "Stand 50 cm to 1 m from the camera with both hands in view.",
      "Bring your hands to either side of the clay and a band appears at that height. Close them to pinch it in, open them to let it swell.",
      "Like real clay, the volume stays the same: squeeze the waist and it grows taller, widen it and it gets lower.",
      "To make it taller, cup the top with both hands and lift. The clay stretches with your hands, and when you let go the view pulls back to fit.",
      "Keep one hand up and tilt your wrist to look down from above.",
      "Press S or the save button to download a GLB file. Press R to start with fresh clay. Press H to hide the guide on the left.",
    ],
  },
  "finger-blade": {
    title: "Finger Blade",
    summary:
      "Slice fruit in midair with your index finger. Your finger only becomes a blade when it swings fast, so moving your hand is not the same as slicing. Keep the streak going for a 10-second Fever, when an open hand becomes a wide blade.",
    howTo: [
      "Stand 50 cm to 1 m from the camera and show your hand with the index finger up.",
      "Only a fast stroke of the index finger slices. A slowly moving hand is not a blade. Slice the watermelon in the middle to start.",
      "Miss 5 fruits and the game is over. Slicing a bomb also costs one. A fist slices nothing.",
      "Keep slicing without a miss to fill the bar at the bottom for a 10-second Fever! Fruit pours in, there are no bombs, and misses do not count.",
      "During Fever, swing an open hand to become a wide blade that cuts everything it passes. The index finger still works. Outside Fever an open hand cuts nothing.",
      "R restarts and M toggles sound. Press D to see the pose and speed checks.",
    ],
  },
  "air-gallery": {
    title: "Air Gallery",
    summary:
      "Browse a wall of 20 masterpieces by hand. Pinch and drag to pan, spread two hands to zoom, and pinch briefly to open a painting.",
    howTo: [
      "Stand 50 cm to 1 m from the camera and show your hand.",
      "Pinch your thumb and index finger to grab the view. Move while pinching and the wall follows; let go and it glides.",
      "Pinch with both hands and spread to zoom in, bring them together to zoom out.",
      "Pinch briefly over a painting to open it. Drag down with one hand or pinch it small to go back to the wall.",
      "With a painting open, rest an open hand over the text on the right and it brightens.",
      "Press T to open the sensitivity panel.",
    ],
  },
  "table-tennis": {
    title: "Gesture Table Tennis",
    summary:
      "Swing your hand like a paddle and play an 11-point match against the computer. Chop down for backspin, brush up for topspin: the ball curves and bounces the way you swung.",
    howTo: [
      "Sit 50 cm to 1 m from the camera.",
      "Show one hand and it becomes the paddle and follows you. Hand shape does not matter.",
      "If your arm gets tired, lower it and raise the other hand. The paddle switches over even mid-rally.",
      "Serve: the ball tosses itself up; swing as it falls. It must bounce once on your side and once on the other.",
      "Swing when the ball has bounced on your side and comes near the paddle. Brush up for topspin, chop down for backspin, hold still to block.",
      "First to 11 wins. R restart, M sound, P pause, D show checks.",
    ],
  },
  "gesture-globe": {
    title: "Gesture Globe",
    summary:
      "Spin a satellite-imagery globe with an open hand, spread thumb and index to fly closer, and point at a country to see its capital, population, state religion and best-known landmark.",
    howTo: [
      "Stand 50 cm to 1 m from the camera and show your hand.",
      "Swipe with all fingers open to spin the globe. A hard swipe keeps it turning a little before it stops.",
      "Fold your middle, ring and little fingers, then spread thumb and index to fly closer; close them to pull back.",
      "Point at a country with your index finger and hold for a moment, or poke it, to see its details. Poke the ocean to close them.",
      "R resets the view, Esc closes the card, H hides the guide on the left.",
    ],
  },
  "hand-runner": {
    title: "Hand Runner",
    summary:
      "Run down a three-lane track on autopilot. Flick your knife-hand sideways to dodge obstacles and chop down to break through barriers. Go for a record in the 30-second challenge or the endless run.",
    howTo: [
      "Stand 50 cm to 1 m from the camera and hold up your hand like a blade, fingertips up.",
      "Flick your wrist to the side, like waving something away, to move one lane over. The hand coming back upright does not count.",
      "Chop your hand down quickly to break the barrier ahead.",
      "The 30-second challenge is for the highest score in 30 seconds; the endless run is for the longest distance before you crash.",
      "Dodge in a row to build a combo that multiplies your score up to 4×.",
      "R restart, M sound.",
    ],
  },
  "particle-universe": {
    title: "Particle Universe",
    summary:
      "Reach into a slowly turning spiral galaxy. An open hand makes particles flow around it like water, a pinch creates gravity, and a fist swallows the galaxy, then bursts it into a supernova.",
    howTo: [
      "Stand 50 cm to 1 m from the camera and show your hand.",
      "Open your hand and move it slowly into the galaxy, or sweep through it fast.",
      "Pinch your thumb and index finger and the particles gather at your fingertips.",
      "Make a fist, wait, then open it all at once.",
      "Open both hands and spread them apart to grow the galaxy. R resets, H hides the guide.",
    ],
  },
  "air-museum": {
    title: "Air Museum",
    wip: "Work in progress",
    summary:
      "Turn artifacts from around the world by hand in a dark museum. As in Air Gallery, a quick pinch on a display case flies you to it, pinch and drag rotates it any way you like, and a two-hand spread brings it right up close.",
    howTo: [
      "Stand 50 cm to 1 m from the camera and show your hand. The ring between your thumb and index finger is the cursor.",
      "Pinch briefly on the door at the entrance, or on a display case in a gallery, to go in. In the domed hall, pinch and drag sideways to look around.",
      "Pinch and drag an artifact to rotate it; pinch with both hands and spread to zoom in.",
      "Pinch with both hands, close them small and let go to step back one level.",
      "Esc step back, M back to the entrance, R reset the pose, H hide the guide.",
    ],
  },
};
