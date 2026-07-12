export interface Product {
  id: string;
  sku: string;
  name: string;
  category: 'Precision Dental Consumables' | 'Laboratory Reagents' | 'Surgical & Clinical';
  description: string;
  longDescription: string;
  origin: string;
  packSize: string;
  certifications: string[];
  keySpec: string;
  image: string;
}

export const CATEGORIES = [
  'Precision Dental Consumables',
  'Laboratory Reagents',
  'Surgical & Clinical'
] as const;

export const PRODUCTS: Product[] = [
  {
    id: 'dent-01',
    sku: 'NXT-DEN-882-FG',
    name: 'Diamond Burs',
    category: 'Precision Dental Consumables',
    description: 'Electroplated natural-diamond FG burs in eight industry-standard shapes, from 801 Round to 859 Pointed Cone.',
    longDescription: 'Selected natural diamond crystals are galvanically bonded to the blank in a single even layer, so the bur cuts the same from first use to last. Available in eight FG shapes (801 Round, 856 Round-End Taper, 847 Flat-End Taper, 837 Flat-End Cylinder, 368 Football, 862 Flame, 878 Torpedo, and 859 Pointed Cone) in ISO sizes 010 to 023, with ISO color-coded grits from extra fine to coarse. European-made; autoclavable to 135°C.',
    origin: 'European Union',
    packSize: '5 burs per blister pack',
    certifications: ['CE-marked', 'Class I (510(k)-exempt)', 'ISO 13485'],
    keySpec: '135°C Autoclavable, Multi-grit Selection',
    image: '/diamond-bur-sphere.png'
  },
  {
    id: 'dent-02',
    sku: 'NXT-DEN-455-ZC',
    name: 'Tungsten Carbide Burs',
    category: 'Precision Dental Consumables',
    description: 'One-piece tungsten carbide burs for cavity preparation and crown sectioning.',
    longDescription: 'Milled from a single piece of tungsten carbide, with no brazed joint to break or run off-center. The blade geometry clears debris quickly and keeps chatter low during high-speed operative work. European-made.',
    origin: 'European Union',
    packSize: '5 burs per pack',
    certifications: ['CE-marked', 'ISO 13485', 'Class I (510(k)-exempt)'],
    keySpec: 'One-piece construction, Anti-vibration blade geometry',
    image: '/tungsten-carbite-bur.png'
  },
  {
    id: 'dent-03',
    sku: 'NXT-DEN-901-KF',
    name: 'Laboratory & CAD/CAM Rotary Instruments',
    category: 'Precision Dental Consumables',
    description: 'Milling burs for CAD/CAM units: zirconia, lithium disilicate, and PMMA.',
    longDescription: 'Diamond- and carbide-coated milling tools sized for common CAD/CAM milling units. Built to hold margins crisp and surfaces smooth across long milling cycles, with tool life to match digital lab throughput on zirconia, lithium disilicate, and PMMA.',
    origin: 'European Union',
    packSize: '3 burs per autoclavable cassette',
    certifications: ['ISO 13485', 'CE-marked', 'Class I (510(k)-exempt)'],
    keySpec: 'Optimized for CAD/CAM milling systems, Extended tool life',
    image: '/CADCAM-milling-bur.jpg'
  },
  {
    id: 'reag-01',
    sku: 'NXT-DEN-122-SS',
    name: 'Steel Burs',
    category: 'Precision Dental Consumables',
    description: 'Hardened surgical-steel burs for dentin removal and low-speed excavation.',
    longDescription: 'Hardened surgical steel with an aggressive but controllable cut, suited to dentin removal, pediatric work, and gross reduction with low-speed handpieces.',
    origin: 'European Union',
    packSize: '10 burs per pack',
    certifications: ['CE-marked', 'ISO 13485', 'Class I (510(k)-exempt)'],
    keySpec: 'Durable surgical steel, optimal for low-speed handpieces',
    image: '/Steel-bur.png'
  },
  {
    id: 'reag-02',
    sku: 'NXT-DEN-605-AP',
    name: 'Abrasives & Polishers',
    category: 'Precision Dental Consumables',
    description: 'Diamond-impregnated silicone polishers for composite, ceramic, and amalgam finishing.',
    longDescription: 'A sequential finishing system: work from coarse to fine to reach a high-gloss, enamel-like surface on composites and ceramics without micro-fractures. Autoclavable and reusable.',
    origin: 'European Union',
    packSize: '12 polishers per assortment',
    certifications: ['CE-marked', 'ISO 13485', 'Class I (510(k)-exempt)'],
    keySpec: 'Diamond-impregnated silicone, Autoclavable',
    image: '/abrasives-and-polishers.png'
  },
  {
    id: 'reag-03',
    sku: 'NXT-DEN-931-PE',
    name: 'Pulp Extractor',
    category: 'Precision Dental Consumables',
    description: 'Barbed broaches that remove pulp tissue intact.',
    longDescription: 'Spirally arranged barbs grip pulp tissue securely so it comes out whole, reducing the risk of canal blockage. European-made stainless steel with color-coded handles for quick size identification.',
    origin: 'European Union',
    packSize: '10 broaches per pack',
    certifications: ['CE-marked', 'ISO 13485', 'Class I (510(k)-exempt)'],
    keySpec: 'Stainless steel, color-coded handles',
    image: '/pulp-extractor.jpg'
  },
  {
    id: 'surg-03',
    sku: 'NXT-SUR-458-OP',
    name: 'Operative Instruments',
    category: 'Surgical & Clinical',
    description: 'Surgical-steel excavators, pluggers, burnishers, and carvers for direct restorations.',
    longDescription: 'A ten-piece restorative set in autoclavable surgical stainless steel with ergonomic handles. Covers placement, shaping, and finishing of direct restorations, with the tactile feedback fine restorative work demands.',
    origin: 'European Union',
    packSize: '10 instruments per set',
    certifications: ['CE-marked', 'Class I (510(k)-exempt)', 'ISO 13485'],
    keySpec: 'Autoclavable stainless steel, Ergonomic handle design',
    image: '/operative-instruments.jpg'
  }
];
