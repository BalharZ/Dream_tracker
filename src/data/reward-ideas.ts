function photo(id: string) {
  return `https://images.unsplash.com/${id}?q=75&w=900&auto=format&fit=crop`;
}

/** S90: treats people can really give themselves. Every photo was checked; photo ids are from Unsplash. */
export const REWARD_IDEAS: Record<string, { name: string; image: string }[]> = {
  "Free": [
    { name: "An hour of doing nothing", image: photo("photo-1450778869180-41d0601e046e") },
    { name: "Long hot bath", image: photo("photo-1507652313519-d4e9174996dd") },
    { name: "An evening with a good book", image: photo("photo-1544716278-ca5e3f4abd8c") },
    { name: "Movie night at home", image: photo("photo-1505686994434-e3cc5abf1330") },
    { name: "Gaming session", image: photo("photo-1534488972407-5a4aa1e47d83") },
    { name: "Slow walk in nature", image: photo("photo-1518495973542-4542c06a5843") },
    { name: "Time to draw or paint", image: photo("photo-1513364776144-60967b0f800f") },
    { name: "Music, no interruptions", image: photo("photo-1511379938547-c1f69419868d") },
  ],
  "Food & drink": [
    { name: "Ice cream", image: photo("photo-1501443762994-82bd5dace89a") },
    { name: "Coffee with a friend", image: photo("photo-1495474472287-4d71bcdd2085") },
    { name: "Pizza night", image: photo("photo-1513104890138-7c749659a591") },
    { name: "Box of chocolates", image: photo("photo-1481391319762-47dff72954d9") },
    { name: "Sushi", image: photo("photo-1579871494447-9811cf80d66c") },
    { name: "Big weekend breakfast", image: photo("photo-1533089860892-a7c6f0a88666") },
    { name: "My favorite sweets", image: photo("photo-1621939514649-280e2ee25f60") },
    { name: "Cupcake", image: photo("photo-1576618148400-f54bed99fcfd") },
    { name: "Dinner at a nice restaurant", image: photo("photo-1414235077428-338989a2e8c0") },
  ],
  "Small treats": [
    { name: "Fun socks", image: photo("photo-1586350977771-b3b0abd50c82") },
    { name: "Plant for my desk", image: photo("photo-1485955900006-10f4d324d411") },
    { name: "New notebook", image: photo("photo-1531346878377-a5be20888e57") },
    { name: "New T-shirt", image: photo("photo-1521572163474-6864f9cf17ab") },
    { name: "New cap", image: photo("photo-1521369909029-2afed882baee") },
    { name: "Sunglasses", image: photo("photo-1511499767150-a48a237f0083") },
  ],
  "Big treats": [
    { name: "Headphones", image: photo("photo-1505740420928-5e560c06d30e") },
    { name: "New clothes", image: photo("photo-1489987707025-afc232f7ea0f") },
    { name: "Cozy hoodie", image: photo("photo-1556821840-3a63f95609a7") },
    { name: "New handbag", image: photo("photo-1591561954557-26941169b49e") },
    { name: "Jewelry", image: photo("photo-1573408301185-9146fe634ad0") },
    { name: "New phone", image: photo("photo-1616348436168-de43ad0db179") },
    { name: "Art for my wall", image: photo("photo-1536924940846-227afb31e2a5") },
  ],
  "Going out": [
    { name: "Cinema", image: photo("photo-1517604931442-7e0c8ed2963c") },
    { name: "Concert", image: photo("photo-1429962714451-bb934ecdc4ec") },
    { name: "Museum or gallery", image: photo("photo-1518998053901-5348d3961a04") },
    { name: "Night out with friends", image: photo("photo-1517457373958-b7bdd4587205") },
    { name: "Hike in the mountains", image: photo("photo-1551632811-561732d1e306") },
    { name: "Cooking class", image: photo("photo-1507048331197-7d4ac70811cf") },
    { name: "VR games", image: photo("photo-1593508512255-86ab42a8e620") },
    { name: "Road trip", image: photo("photo-1469854523086-cc02fe5d8800") },
    { name: "Weekend by the sea", image: photo("photo-1506929562872-bb421503ef21") },
  ],
  "Body & mind": [
    { name: "Massage", image: photo("photo-1544161515-4ab6ce6db874") },
    { name: "Yoga by the water", image: photo("photo-1506126613408-eca07ce68773") },
    { name: "Month at the gym", image: photo("photo-1534438327276-14e5300c3a48") },
  ],
};
