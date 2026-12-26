export const SITE_PAGES = [
  {
    slug: "about",
    label: "About",
    title: "More than protection.\nA little piece of you.",
    content: `PhoneCaseArt is a small online shop built around a simple idea. A phone case can protect a device and still say something about the person carrying it. We bring together expressive designs and different styles so you can find a case that feels right for you.

Building the shop from the ground up has taken patience. There are many details behind a clear shopping experience, from organising designs and phone model options to making shipping information and the basket easier to understand. Working through those details has reminded us how much care goes into making a store feel straightforward to use.

We think about the relationship between the artwork and the case itself. Colour, composition and the placement of details matter, especially around the camera opening and the edges. When you choose a phone model and case type from the options on a product page, those choices help you find the version intended for your device.

Our collections make it easier to explore different moods. Retro brings warm shapes and nostalgic colour, Nature & Colour draws on botanical detail, Art & Abstract plays with expressive forms, and Minimal & Modern offers a quieter look. The aim is to give you room to find your own style.

We want your experience with PhoneCaseArt to feel clear and personal. Take a look at the product details, check your model before ordering, and contact us if you have a question. Your feedback helps us keep improving the shop and the way we present each design.`,
    published: true
  },
  {
    slug: "contact",
    label: "Contact",
    title: "Contact PhoneCaseArt",
    content: "",
    published: false
  },
  {
    slug: "shipping",
    label: "Shipping Information",
    title: "Shipping information",
    content: "Approximate shipping prices and delivery times by region. Your exact shipping price is calculated in your bag after you select your country.\n\nThese prices are approximate. The exact shipping price for your country is shown in your bag at checkout.",
    published: true
  },
  {
    slug: "returns",
    label: "Returns & Refunds",
    title: "Returns & refunds",
    content: "",
    published: false
  },
  {
    slug: "privacy",
    label: "Privacy Policy",
    title: "Privacy policy",
    content: "",
    published: false
  },
  {
    slug: "terms",
    label: "Terms & Conditions",
    title: "Terms & conditions",
    content: "",
    published: false
  },
  {
    slug: "faq",
    label: "FAQ",
    title: "Frequently asked questions",
    content: "",
    published: false
  }
];

export const SITE_DESIGN_DEFAULTS = {
  hero: {
    eyebrow: "Designed to be different",
    title: "Your Phone.\nYour Style.\nYour Art.",
    description: "Discover distinctive phone case designs inspired by art, nature and creativity. Make every detail yours.",
    button_text: "Explore collection",
    image_key: "",
    image_url: ""
  },
  collections: {
    title: "Shop by collection",
    subtitle: "Designed for the way you express yourself."
  },
  "collection-retro": {title: "Retro", subtitle: "Explore designs →", image_key: "", image_url: ""},
  "collection-nature": {title: "Nature & Colour", subtitle: "Explore designs →", image_key: "", image_url: ""},
  "collection-abstract": {title: "Art & Abstract", subtitle: "Explore designs →", image_key: "", image_url: ""},
  "collection-minimal": {title: "Minimal & Modern", subtitle: "Explore designs →", image_key: "", image_url: ""}
};

export const SITE_DESIGN_SLOTS = Object.keys(SITE_DESIGN_DEFAULTS);

export function parseJsonObject(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value !== "string") return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
