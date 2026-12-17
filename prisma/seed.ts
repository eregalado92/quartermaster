/// <reference types="node" />
import "dotenv/config";
import { hash } from "@node-rs/argon2";
import { prisma } from "../src/db.js";

// Demo data for Quartermaster. Safe to run again: it clears the store tables first.

const categories = [
  { name: "Packs", slug: "packs" },
  { name: "Footwear", slug: "footwear" },
  { name: "Lighting", slug: "lighting" },
  { name: "Comms", slug: "comms" },
  { name: "Shelter", slug: "shelter" },
  { name: "Field Kitchen", slug: "field-kitchen" },
];

// Prices are in cents: 18900 = $189.00. Integers avoid floating-point rounding errors.
const products = [
  {
    sku: "PK-001",
    name: "Ridgeline 45L Pack",
    category: "packs",
    priceCents: 18900,
    stock: 24,
    description:
      "Top-loading 45 liter pack with a ventilated frame and hip-belt pockets.",
  },
  {
    sku: "PK-002",
    name: "Courier 25L Daypack",
    category: "packs",
    priceCents: 8900,
    stock: 40,
    description: "Weatherproof 25 liter daypack with a padded laptop sleeve.",
  },
  {
    sku: "PK-003",
    name: "Assault Sling 12L",
    category: "packs",
    priceCents: 6400,
    stock: 3,
    description:
      "Low-profile sling with MOLLE webbing and a quick-access pocket.",
  },
  {
    sku: "FW-001",
    name: "Trailhead Mid Boot",
    category: "footwear",
    priceCents: 16500,
    stock: 18,
    description: "Waterproof mid-height hiking boot with a grippy lug sole.",
  },
  {
    sku: "FW-002",
    name: "Desert Patrol Boot",
    category: "footwear",
    priceCents: 14900,
    stock: 12,
    description: "Breathable 8 inch boot in coyote brown for hot, dry terrain.",
  },
  {
    sku: "FW-003",
    name: "Camp Slip-On",
    category: "footwear",
    priceCents: 5900,
    stock: 0,
    description: "Packable camp shoe for the end of a long day.",
  },
  {
    sku: "LT-001",
    name: "Beacon 1200 Headlamp",
    category: "lighting",
    priceCents: 7400,
    stock: 35,
    description: "1200 lumen rechargeable headlamp with a red night mode.",
  },
  {
    sku: "LT-002",
    name: "Signal Lantern",
    category: "lighting",
    priceCents: 4900,
    stock: 22,
    description: "Collapsible LED lantern that doubles as a power bank.",
  },
  {
    sku: "LT-003",
    name: "Tactical Flashlight 900",
    category: "lighting",
    priceCents: 6900,
    stock: 5,
    description: "Aluminum 900 lumen flashlight with a strobe mode.",
  },
  {
    sku: "CM-001",
    name: "Ridge Two-Way Radio Pair",
    category: "comms",
    priceCents: 12900,
    stock: 14,
    description: "Pair of 22 channel radios with a 35 mile rated range.",
  },
  {
    sku: "CM-002",
    name: "Solar Weather Radio",
    category: "comms",
    priceCents: 5900,
    stock: 30,
    description: "Hand-crank and solar NOAA weather radio with USB charging.",
  },
  {
    sku: "CM-003",
    name: "Satellite Messenger",
    category: "comms",
    priceCents: 34900,
    stock: 2,
    description:
      "Two-way satellite texting and SOS where phones have no signal.",
  },
  {
    sku: "SH-001",
    name: "Outpost 2P Tent",
    category: "shelter",
    priceCents: 27900,
    stock: 9,
    description: "Freestanding two-person tent with two doors and vestibules.",
  },
  {
    sku: "SH-002",
    name: "Poncho Liner",
    category: "shelter",
    priceCents: 4500,
    stock: 50,
    description: "Lightweight quilted liner, the field favorite blanket.",
  },
  {
    sku: "SH-003",
    name: "Ultralight Tarp 3x3",
    category: "shelter",
    priceCents: 9900,
    stock: 16,
    description: "Silnylon 3 by 3 meter tarp with reinforced tie-outs.",
  },
  {
    sku: "FK-001",
    name: "Titan Stove Kit",
    category: "field-kitchen",
    priceCents: 7900,
    stock: 20,
    description: "Canister stove with a nesting 1 liter titanium pot.",
  },
  {
    sku: "FK-002",
    name: "Insulated Canteen 1L",
    category: "field-kitchen",
    priceCents: 3900,
    stock: 60,
    description:
      "Double-wall steel canteen that keeps water cold for 24 hours.",
  },
  {
    sku: "FK-003",
    name: "Water Filter Straw",
    category: "field-kitchen",
    priceCents: 2900,
    stock: 4,
    description: "Filters 4000 liters of water, no batteries needed.",
  },
];

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

async function main() {
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!adminPassword) {
    throw new Error("Set SEED_ADMIN_PASSWORD in .env before seeding.");
  }

  // Clear in child-to-parent order so foreign keys never block a delete.
  await prisma.review.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();
  await prisma.user.deleteMany();

  const admin = await prisma.user.create({
    data: {
      email: "admin@quartermaster.dev",
      name: "Store Admin",
      role: "ADMIN",
      passwordHash: await hash(adminPassword),
    },
  });
  // Public demo account so visitors can try the API. Its password is not a secret.
  const demo = await prisma.user.create({
    data: {
      email: "demo@quartermaster.dev",
      name: "Demo Customer",
      passwordHash: await hash("demo-password"),
    },
  });

  const categoryIds = new Map<string, string>();
  for (const c of categories) {
    const created = await prisma.category.create({ data: c });
    categoryIds.set(c.slug, created.id);
  }

  const created: { id: string; sku: string; priceCents: number }[] = [];
  for (const p of products) {
    const categoryId = categoryIds.get(p.category);
    if (!categoryId) throw new Error(`Unknown category ${p.category}`);
    created.push(
      await prisma.product.create({
        data: {
          sku: p.sku,
          name: p.name,
          slug: slugify(p.name),
          description: p.description,
          priceCents: p.priceCents,
          stock: p.stock,
          categoryId,
        },
      }),
    );
  }

  // A few past orders and reviews so the admin reports have data on day one.
  const pick = (sku: string) => {
    const product = created.find((p) => p.sku === sku);
    if (!product) throw new Error(`Unknown sku ${sku}`);
    return product;
  };
  const pastOrders = [
    {
      daysAgo: 21,
      status: "DELIVERED",
      items: [
        ["PK-001", 1],
        ["LT-001", 2],
      ],
    },
    {
      daysAgo: 14,
      status: "DELIVERED",
      items: [
        ["FW-001", 1],
        ["FK-002", 2],
      ],
    },
    {
      daysAgo: 9,
      status: "SHIPPED",
      items: [
        ["CM-001", 1],
        ["SH-002", 3],
      ],
    },
    {
      daysAgo: 3,
      status: "PACKED",
      items: [
        ["SH-001", 1],
        ["FK-001", 1],
      ],
    },
    {
      daysAgo: 1,
      status: "PLACED",
      items: [
        ["LT-001", 1],
        ["FK-003", 2],
      ],
    },
  ] as const;

  for (const o of pastOrders) {
    const lines = o.items.map(([sku, quantity]) => {
      const product = pick(sku);
      return {
        productId: product.id,
        quantity,
        unitPriceCents: product.priceCents,
      };
    });
    await prisma.order.create({
      data: {
        userId: demo.id,
        status: o.status,
        createdAt: new Date(Date.now() - o.daysAgo * 24 * 60 * 60 * 1000),
        totalCents: lines.reduce(
          (sum, l) => sum + l.quantity * l.unitPriceCents,
          0,
        ),
        items: { create: lines },
      },
    });
  }

  await prisma.review.createMany({
    data: [
      {
        productId: pick("PK-001").id,
        userId: demo.id,
        rating: 5,
        comment: "Carried it 40 miles. Hip belt never slipped.",
      },
      {
        productId: pick("LT-001").id,
        userId: demo.id,
        rating: 4,
        comment: "Bright, and the red mode saves your night vision.",
      },
      {
        productId: pick("FW-001").id,
        userId: demo.id,
        rating: 5,
        comment: "Dry feet through two creek crossings.",
      },
      {
        productId: pick("PK-001").id,
        userId: admin.id,
        rating: 4,
        comment: "Solid pack. Wish it came in olive.",
      },
    ],
  });

  console.log(
    `Seeded ${categories.length} categories, ${products.length} products, ${pastOrders.length} orders and 2 users.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
