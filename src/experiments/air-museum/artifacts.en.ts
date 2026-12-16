import type { Artifact } from "./artifacts";

/** 영어 카드 글. 한국 유물 이름·소장처는 국가유산청·국립중앙박물관이 쓰는 영어 이름을 따랐다 */
export type ArtifactText = Pick<Artifact, "name" | "artist" | "era" | "material" | "holder" | "description">;

const UNKNOWN = "Unknown";
const CAST_NOTE = " (this model is a scan of a plaster cast)";

export const ARTIFACTS_EN: Record<string, ArtifactText> = {
  "pensive-bodhisattva": {
    name: "Gilt-bronze Pensive Bodhisattva",
    artist: UNKNOWN,
    era: "Three Kingdoms period, early 7th century",
    material: "Gilt bronze",
    holder: "National Museum of Korea",
    description:
      "A bodhisattva sunk in deep thought, one leg resting on the other knee and a finger touching the cheek. Formerly designated National Treasure No. 83, it is counted among the finest Buddhist sculptures of 6th–7th century East Asia. Its simple crown of three peaks and softly flowing drapery stand out.",
  },
  "cheonmachong-crown": {
    name: "Gold Crown from Cheonmachong Tomb",
    artist: UNKNOWN,
    era: "Silla, 5th century",
    material: "Gold, jade",
    holder: "Gyeongju National Museum",
    description:
      "A Silla gold crown, 32.5 cm tall, excavated from the Cheonmachong tomb in Gyeongju in 1973. Three uprights shaped like the character 出 rise from the front of the headband, with two antler-shaped ones at the back. Countless gold spangles and comma-shaped jades hang from it so that it glitters with every movement.",
  },
  "seongdeok-bell": {
    name: "Sacred Bell of Great King Seongdeok",
    artist: UNKNOWN,
    era: "Unified Silla, 771",
    material: "Bronze",
    holder: "Gyeongju National Museum",
    description:
      "King Gyeongdeok began this bell in memory of his father, King Seongdeok, and it was finished in 771 under his son, King Hyegong. At 3.66 m tall it is the largest surviving Unified Silla bell in Korea, also known as the Emille Bell. It is famous for the flying celestial figures on its body and its clear, long-lasting ring.",
  },
  "horse-rider-vessel": {
    name: "Pottery Vessel in the Shape of a Horse Rider",
    artist: UNKNOWN,
    era: "Silla, 6th century",
    material: "Stoneware",
    holder: "National Museum of Korea",
    description:
      "Two figures, a master and his attendant, were found together in the Geumnyeongchong tomb in Gyeongju; this is the master. Water poured into the cup-shaped mouth on the horse's rump flows out of a long spout at its chest. Its detailed harness and clothing make it an important source for the study of dress and horse gear of the time.",
  },
  "celadon-incense-burner": {
    name: "Celadon Incense Burner with Openwork Seven Treasures Design",
    artist: UNKNOWN,
    era: "Goryeo, 12th century",
    material: "Celadon",
    holder: "National Museum of Korea",
    description:
      "A masterpiece of Goryeo celadon made of three parts: a lid the smoke escapes through, a body where the incense burns, and a stand. The lid is pierced with a seven-treasures pattern, the body is wrapped in lotus petals, and the stand rests on the backs of three small rabbits. Incised, relief, openwork and inlay techniques come together in one vessel.",
  },
  pieta: {
    name: "Pietà",
    artist: "Michelangelo Buonarroti",
    era: "Italian Renaissance, 1498–1499",
    material: "Marble" + CAST_NOTE,
    holder: "St. Peter's Basilica (Vatican)",
    description:
      "The Virgin Mary holds the body of Jesus, taken down from the cross, across her lap. Michelangelo finished it in his early twenties, and it is said to be the only work he ever signed. Its triangular composition holds grief and calm together.",
  },
  laocoon: {
    name: "Laocoön and His Sons",
    artist: "Attributed to Agesander, Athenodoros and Polydorus",
    era: "Ancient Greece and Rome, c. 1st century BCE",
    material: "Marble" + CAST_NOTE,
    holder: "Vatican Museums",
    description:
      "The Trojan priest Laocoön and his two sons struggle in the coils of sea serpents. Unearthed in Rome in 1506, it deeply influenced Michelangelo and other Renaissance artists. The anguished faces and twisting bodies show the drama of Hellenistic sculpture at its best.",
  },
  "venus-de-milo": {
    name: "Venus de Milo",
    artist: "Unknown (probably Alexandros of Antioch)",
    era: "Ancient Greece, 2nd century BCE (Hellenistic)",
    material: "Marble" + CAST_NOTE,
    holder: "Louvre Museum",
    description:
      "A statue of a goddess found on the Aegean island of Milos in 1820, thought to be Aphrodite, goddess of love. Both arms were already missing when it was found, and what she once held is still unknown. Her gently twisting pose contrasts with the drapery slipping down her hips.",
  },
  "artemision-zeus": {
    name: "Zeus of Artemision",
    artist: UNKNOWN,
    era: "Ancient Greece, c. 460 BCE",
    material: "Bronze" + CAST_NOTE,
    holder: "National Archaeological Museum, Athens",
    description:
      "A bronze statue pulled from the sea off Cape Artemision, Greece, in 1926. He stands with arms spread wide, about to throw something: a thunderbolt would make him Zeus, a trident Poseidon, and opinion is still divided. It is one of the rare surviving original bronzes of Classical Greece.",
  },
  "apollo-belvedere": {
    name: "Apollo Belvedere",
    artist: "Unknown (probably after a bronze by Leochares)",
    era: "Ancient Rome, c. 2nd century (copy of a 4th-century BCE Greek original)",
    material: "Marble" + CAST_NOTE,
    holder: "Vatican Museums",
    description:
      "Apollo just after loosing an arrow, named after the Belvedere courtyard in the Vatican where it once stood. In the 18th century it was praised as the most perfectly beautiful of all ancient sculptures. What survives is thought to be a Roman marble copy of a Greek bronze original.",
  },
  "apollo11-columbia": {
    name: "Apollo 11 Command Module Columbia",
    artist: "North American Rockwell (manufacturer)",
    era: "United States, 1969",
    material: "Aluminum alloy, stainless steel, heat-shield material",
    holder: "Smithsonian National Air and Space Museum",
    description:
      "The command module of Apollo 11, which carried Neil Armstrong, Buzz Aldrin and Michael Collins to the Moon and back in July 1969. It is the only part of the spacecraft that returned to Earth with the three astronauts, and scorch marks from reentry still cover its surface. It stands for humanity's first Moon landing.",
  },
  "lincoln-life-mask": {
    name: "Lincoln Life Mask",
    artist: "Clark Mills",
    era: "United States, 1865",
    material: "Plaster",
    holder: "Smithsonian National Portrait Gallery",
    description:
      "In February 1865 the sculptor Clark Mills made this mask by applying plaster directly to the face of the living Abraham Lincoln. Taken about two months before his assassination, it records a face worn thin by the Civil War. Compared with a mask made in 1860, it shows how much Lincoln had changed.",
  },
};
