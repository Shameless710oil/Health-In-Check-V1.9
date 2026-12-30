import { KnowledgeBase, SubscriptionPlan, UserTier } from './types';

export const PLANS: Record<UserTier, SubscriptionPlan> = {
  [UserTier.FREE]: {
    id: UserTier.FREE,
    name: "Starter",
    price: "Free",
    priceValue: 0,
    scansPerDay: 3,
    generationsPerDay: 3,
    adFree: false,
    billingPeriod: 'free',
    features: [
      "Basic Ingredient Analysis",
      "3 Scans per day",
      "3 Meal/Workout Ideas per day",
      "Shareable @food.chem.intel Story Cards"
    ]
  },
  [UserTier.PASS]: {
    id: UserTier.PASS,
    name: "30-Day Pantry Cleanout Pass",
    price: "$9.99 / 30 days",
    priceValue: 9.99,
    scansPerDay: 50,
    generationsPerDay: 15,
    adFree: true,
    billingPeriod: 'one_time_30d',
    badge: "MOST POPULAR • NO SUBSCRIPTION",
    features: [
      "50 Scans per day for 30 days",
      "Full Drug-Food Interaction Checker",
      "EU vs. USA Banned Chemical Dossiers",
      "Ad-Free Experience",
      "One-Time Pass (No Auto-Renew)"
    ]
  },
  [UserTier.STANDARD]: {
    id: UserTier.STANDARD,
    name: "Standard Watchdog",
    price: "$4.99/mo",
    priceValue: 4.99,
    scansPerDay: 20,
    generationsPerDay: 10,
    adFree: true,
    billingPeriod: 'monthly',
    features: [
      "Everything in Starter",
      "Ad-Free Experience",
      "20 Scans per day",
      "10 Meal/Workout Ideas",
      "Drug Interaction Checker"
    ]
  },
  [UserTier.ULTRA]: {
    id: UserTier.ULTRA,
    name: "Ultra Health",
    price: "$19.99/mo",
    priceValue: 19.99,
    scansPerDay: -1, // Unlimited
    generationsPerDay: -1,
    adFree: true,
    billingPeriod: 'monthly',
    badge: "UNLIMITED AI + AUDITS",
    features: [
      "Unlimited Scans & Analysis",
      "Unlimited AI Generations",
      "Priority Processing",
      "Advanced Toxicology Reports",
      "Weekly/Monthly/Yearly Nutrition Audits"
    ]
  }
};

// Sourced from @food.chem.intel investigative toxicology audit database
export const KNOWLEDGE_BASE: KnowledgeBase = {
  hazardous_additives: {
    "potassium bromate": {
      "risk_level": "CRITICAL",
      "function": "Dough Conditioner",
      "health_impact": "Class 2B Carcinogen. Linked to kidney damage, thyroid tumors, and DNA oxidative damage.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: BANNED | 🇬🇧 UK: BANNED | 🇨🇦 CA: BANNED",
      "verdict": "AVOID. Banned in almost every industrialized nation.",
      "citation_source": "IARC Monograph Vol. 73",
      "citation_url": "https://monographs.iarc.who.int/wp-content/uploads/2018/06/mono73-17.pdf",
      "aliases": ["bromated flour", "e924"]
    },
    "azodicarbonamide": {
      "risk_level": "HIGH",
      "function": "Bleaching & Foaming Agent",
      "health_impact": "Respiratory sensitizer. Breaks down during baking into urethane and semicarbazide (carcinogens).",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: BANNED | 🇦🇺 Aus: BANNED",
      "verdict": "AVOID. Industrial blowing agent used in yoga mats.",
      "citation_source": "EFSA Journal 2005",
      "citation_url": "https://efsa.onlinelibrary.wiley.com/doi/abs/10.2903/j.efsa.2005.236",
      "aliases": ["ada", "e927"]
    },
    "titanium dioxide": {
      "risk_level": "HIGH",
      "function": "Whitening Nanoparticle Pigment",
      "health_impact": "Nanoparticles accumulate in intestinal Peyer's patches; genotoxicity and DNA strand breaks cannot be ruled out.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: BANNED (2022)",
      "verdict": "AVOID. Banned across Europe over genotoxicity concerns.",
      "citation_source": "EFSA Safety Assessment of E171 (2021)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/6585",
      "aliases": ["e171", "ci 77891", "tio2"]
    },
    "brominated vegetable oil": {
      "risk_level": "CRITICAL",
      "function": "Citrus Emulsifier",
      "health_impact": "Bromine bioaccumulation causing thyroid toxicity, neurological impairment, and memory loss.",
      "regulatory_status": "🇺🇸 USA: Revoked (2024) | 🇪🇺 EU: BANNED | 🇯🇵 JP: BANNED",
      "verdict": "DANGEROUS. Organobromine chemical banned globally.",
      "citation_source": "FDA Revocation Rule 2024",
      "citation_url": "https://www.fda.gov/food/food-additives-petitions/brominated-vegetable-oil-bvo",
      "aliases": ["bvo", "e443"]
    },
    "bha": {
      "risk_level": "MODERATE",
      "function": "Synthetic Antioxidant Preservative",
      "health_impact": "Reasonably anticipated to be a human carcinogen (NTP) and xenoestrogenic endocrine disruptor.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: Restricted",
      "verdict": "CAUTION. Endocrine disruptor & NTP listed carcinogen.",
      "citation_source": "National Toxicology Program (Report 15)",
      "citation_url": "https://ntp.niehs.nih.gov/ntp/roc/content/profiles/butylatedhydroxyanisole.pdf",
      "aliases": ["butylated hydroxyanisole", "e320"]
    },
    "bht": {
      "risk_level": "MODERATE",
      "function": "Synthetic Preservative",
      "health_impact": "Hepatic enzyme induction and thyroid follicular hyperplasia in animal toxicology studies.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: Restricted",
      "verdict": "CAUTION. Petroleum-derived toluene antioxidant.",
      "citation_source": "EFSA Scientific Opinion on BHT",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/2588",
      "aliases": ["butylated hydroxytoluene", "e321"]
    },
    "tbhq": {
      "risk_level": "MODERATE",
      "function": "Synthetic Lipid Preservative",
      "health_impact": "Linked to T-cell immune response suppression and vision/neurological disturbances at high exposure.",
      "regulatory_status": "🇺🇸 USA: Legal (<0.02%) | 🇯🇵 JP: BANNED",
      "verdict": "CAUTION. Butane-derived preservative linked to immune modulation.",
      "citation_source": "Int. Journal of Environmental Research & Public Health",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/33809446/",
      "aliases": ["tertiary butylhydroquinone", "tert-butylhydroquinone", "e319"]
    },
    "red 40": {
      "risk_level": "MODERATE",
      "function": "Synthetic Petroleum Azo Dye",
      "health_impact": "Linked to neurobehavioral hyperactivity in children, colonic inflammation, and trace benzidine contaminants.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: Warning Label Required",
      "verdict": "CAUTION. Requires child hyperactivity warning label in Europe.",
      "citation_source": "OEHHA Neurobehavioral Assessment / PubMed",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/23026007/",
      "aliases": ["fd&c red no. 40", "fd&c red 40", "red no. 40", "red no 40", "allura red", "e129"]
    },
    "yellow 5": {
      "risk_level": "MODERATE",
      "function": "Synthetic Azo Dye",
      "health_impact": "Hypersensitivity reactions, neurobehavioral agitation, and lymphocyte DNA damage at elevated concentrations.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: Warning Label Required",
      "verdict": "CAUTION. Synthetic coal-tar/petroleum tartrazine dye.",
      "citation_source": "PubMed: Genotoxicity of Tartrazine",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/29149841/",
      "aliases": ["tartrazine", "fd&c yellow no. 5", "fd&c yellow 5", "yellow no 5", "e102"]
    },
    "yellow 6": {
      "risk_level": "MODERATE",
      "function": "Synthetic Azo Dye",
      "health_impact": "Linked to adrenal/testicular tumors in animal assays and hyperactivity in sensitive children.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: Warning Label Required",
      "verdict": "CAUTION. Requires EU warning label.",
      "citation_source": "EFSA Re-evaluation of Sunset Yellow FCF",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/1330",
      "aliases": ["sunset yellow", "fd&c yellow no. 6", "fd&c yellow 6", "yellow no 6", "e110"]
    },
    "blue 1": {
      "risk_level": "MODERATE",
      "function": "Synthetic Triphenylmethane Dye",
      "health_impact": "Crosses blood-brain barrier in compromised states and inhibits mitochondrial respiration in vitro.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: Restricted",
      "verdict": "CAUTION. Purely cosmetic synthetic dye.",
      "citation_source": "Journal of Pediatrics / Toxicology",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/23026007/",
      "aliases": ["brilliant blue", "fd&c blue no. 1", "fd&c blue 1", "blue no 1", "e133"]
    },
    "caramel color": {
      "risk_level": "MODERATE",
      "function": "Artificial Coloring (Class III/IV)",
      "health_impact": "Ammonia-sulfite process produces 4-methylimidazole (4-MEI), a California Prop 65 listed carcinogen.",
      "regulatory_status": "🇺🇸 USA: Legal (Prop 65 Warning in CA) | 🇪🇺 EU: E150d",
      "verdict": "CAUTION. Watch for 4-MEI contaminant in colas and sauces.",
      "citation_source": "NTP Technical Report on 4-Methylimidazole",
      "citation_url": "https://ntp.niehs.nih.gov/publications/reports/tr/500s/tr535",
      "aliases": ["caramel color iv", "class iv caramel", "e150d", "artificial caramel color"]
    },
    "sodium nitrite": {
      "risk_level": "HIGH",
      "function": "Meat Curing & Color Fixative",
      "health_impact": "Reacts with secondary amines in stomach acid or high heat to form carcinogenic N-nitrosamines.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: Strictly Capped",
      "verdict": "AVOID HIGH INTAKE. Linked to colorectal cancer risk (WHO Group 1 processed meat).",
      "citation_source": "IARC / WHO Monograph on Ingested Nitrates and Nitrites",
      "citation_url": "https://monographs.iarc.who.int/list-of-classifications",
      "aliases": ["sodium nitrate", "e250", "e251"]
    },
    "propylparaben": {
      "risk_level": "HIGH",
      "function": "Antimicrobial Preservative",
      "health_impact": "Estrogenic endocrine disruptor linked to decreased sperm counts and altered reproductive signaling.",
      "regulatory_status": "🇺🇸 USA: Banned in CA (2027) | 🇪🇺 EU: BANNED in Food",
      "verdict": "AVOID. Endocrine-disrupting paraben banned in EU food.",
      "citation_source": "EFSA Opinion on Parabens in Food",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/83",
      "aliases": ["propyl paraben", "e216", "e217"]
    },
    "carrageenan": {
      "risk_level": "MODERATE",
      "function": "Polysaccharide Thickener & Stabilizer",
      "health_impact": "Triggers TLR4 innate immune pathway, tight-junction intestinal permeability, and colonic inflammation.",
      "regulatory_status": "🇺🇸 USA: Legal (Barred from Organic in EU infant formula) | 🇪🇺 EU: Restricted",
      "verdict": "CAUTION. Known gastrointestinal inflammatory trigger.",
      "citation_source": "Environmental Health Perspectives: Review of Carrageenan",
      "citation_url": "https://www.ncbi.nlm.nih.gov/pmc/articles/PMC1240459/",
      "aliases": ["degraded carrageenan", "e407"]
    },
    "polysorbate 80": {
      "risk_level": "MODERATE",
      "function": "Synthetic Surfactant Emulsifier",
      "health_impact": "Erodes intestinal mucosal barrier, alters microbiome composition, and promotes low-grade metabolic endotoxemia.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: E433",
      "verdict": "CAUTION. Gut mucus barrier disruptor.",
      "citation_source": "Nature: Dietary Emulsifiers Impact the Mouse Gut Microbiota",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/25731162/",
      "aliases": ["tween 80", "e433"]
    },
    "high fructose corn syrup": {
      "risk_level": "MODERATE",
      "function": "Industrial Sweetener",
      "health_impact": "Bypasses hepatic phosphofructokinase regulation, driving rapid de novo lipogenesis, uric acid elevation, and NAFLD.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: Quota/Isoglucose Restricted",
      "verdict": "AVOID. Primary driver of hepatic insulin resistance.",
      "citation_source": "American Journal of Clinical Nutrition",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/15051594/",
      "aliases": ["hfcs", "high-fructose corn syrup", "hfcs-55", "hfcs-42", "corn syrup solids"]
    },
    "acesulfame potassium": {
      "risk_level": "MODERATE",
      "function": "Artificial Non-Nutritive Sweetener",
      "health_impact": "Disrupts gut bacterial diversity and cephalic phase insulin signaling in metabolic studies.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: E950",
      "verdict": "CAUTION. Synthetic sulfonamide derivative sweetener.",
      "citation_source": "PLOS Medicine: Artificial Sweeteners & Risk",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/35324894/",
      "aliases": ["acesulfame k", "ace-k", "e950"]
    },
    "red 3": {
      "risk_level": "CRITICAL",
      "function": "Synthetic Xanthene Dye (Erythrosine)",
      "health_impact": "Causes thyroid follicular tumors in rodent bioassays; FDA invoked the Delaney Clause to revoke authorization for food and ingested drugs.",
      "regulatory_status": "🇺🇸 USA: Revoked (2025, phase-out 2027) | 🇪🇺 EU: Restricted (Cocktail cherries only) | 🇦🇺 Aus: BANNED",
      "verdict": "AVOID. Thyroid carcinogen revoked by the FDA for food use.",
      "citation_source": "FDA Revocation of FD&C Red No. 3 (2025)",
      "citation_url": "https://www.fda.gov/food/hfp-constituent-updates/fda-revoke-authorization-use-red-no-3-food-and-ingested-drugs",
      "aliases": ["erythrosine", "fd&c red no. 3", "fd&c red 3", "red no. 3", "red no 3", "e127"]
    },
    "blue 2": {
      "risk_level": "MODERATE",
      "function": "Synthetic Indigoid Dye (Indigo Carmine)",
      "health_impact": "Associated with elevated brain glioma signals in chronic rodent studies and hypersensitivity reactions with zero nutritional benefit.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: E132 Restricted (Strict ADI)",
      "verdict": "CAUTION. Purely cosmetic petroleum-derived synthetic dye.",
      "citation_source": "EFSA Re-evaluation of Indigo Carmine (E 132)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/3768",
      "aliases": ["indigo carmine", "indigotine", "fd&c blue no. 2", "fd&c blue 2", "blue no. 2", "blue no 2", "e132"]
    },
    "green 3": {
      "risk_level": "MODERATE",
      "function": "Synthetic Triphenylmethane Dye (Fast Green FCF)",
      "health_impact": "Linked to bladder and testicular tumor signals in animal bioassays; poorly absorbed but banned as a food color across Europe.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: BANNED | 🇬🇧 UK: BANNED",
      "verdict": "AVOID. Synthetic petroleum dye banned in the EU and UK.",
      "citation_source": "PubMed: Toxicology of Food Dyes Review",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/23026007/",
      "aliases": ["fast green fcf", "fd&c green no. 3", "fd&c green 3", "green no. 3", "green no 3", "e143"]
    },
    "citrus red 2": {
      "risk_level": "HIGH",
      "function": "Synthetic Azo Citrus Peel Dye",
      "health_impact": "Classified as an IARC Group 2B possible human carcinogen linked to urinary bladder tumors in animal toxicology studies.",
      "regulatory_status": "🇺🇸 USA: Legal (Orange skins only) | 🇪🇺 EU: BANNED | 🇨🇦 CA: BANNED",
      "verdict": "AVOID. IARC Group 2B carcinogen banned in Europe and Canada.",
      "citation_source": "IARC Monograph Classifications",
      "citation_url": "https://monographs.iarc.who.int/list-of-classifications",
      "aliases": ["citrus red no. 2", "citrus red no 2", "e121"]
    },
    "sodium benzoate": {
      "risk_level": "MODERATE",
      "function": "Synthetic Antimicrobial Preservative",
      "health_impact": "Can react with ascorbic acid (Vitamin C) under heat or light to form carcinogenic benzene; paired with azo dyes, linked to child hyperactivity.",
      "regulatory_status": "🇺🇸 USA: Legal (<0.1%) | 🇪🇺 EU: E211 Restricted (ADI 5 mg/kg)",
      "verdict": "CAUTION. Avoid especially in beverages containing ascorbic acid.",
      "citation_source": "NIH PubMed: Sodium Benzoate & Benzene Formation",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/?term=sodium+benzoate+benzene+ascorbic+acid",
      "aliases": ["benzoate of soda", "benzoic acid", "e211", "e210"]
    },
    "potassium sorbate": {
      "risk_level": "LOW/MODERATE",
      "function": "Synthetic Antifungal Preservative",
      "health_impact": "Lower acute toxicity than benzoates, but elevated exposure showed in vitro lymphocyte genotoxicity and occasional contact urticaria.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E202 (Strict Group ADI)",
      "verdict": "LIMIT. Industrial preservative marker in shelf-stable packaged foods.",
      "citation_source": "EFSA Re-evaluation of Sorbic Acid & Potassium Sorbate (E 200-203)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/4144",
      "aliases": ["sorbic acid", "e202", "e200"]
    },
    "calcium propionate": {
      "risk_level": "LOW/MODERATE",
      "function": "Bakery Mold Inhibitor",
      "health_impact": "Double-blind pediatric trial linked daily bread propionate to irritability, restlessness, and sleep disturbance; metabolic research shows elevated glucagon and insulin resistance.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E282 (Capped in baked goods)",
      "verdict": "LIMIT. Linked to pediatric behavioral sensitivity and metabolic glucagon spikes.",
      "citation_source": "Journal of Paediatrics and Child Health / PubMed",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/12173999/",
      "aliases": ["sodium propionate", "propionic acid", "e282", "e281"]
    },
    "sodium nitrate": {
      "risk_level": "HIGH",
      "function": "Meat Curing & Color Stabilizer",
      "health_impact": "Reduced by oral and gut bacteria into nitrite, forming carcinogenic N-nitrosamines associated with elevated colorectal cancer risk.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: E251 Strictly Capped",
      "verdict": "AVOID HIGH INTAKE. N-nitrosamine precursor in cured processed meats.",
      "citation_source": "EFSA Re-evaluation of Sodium & Potassium Nitrate (E 251-252)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/4787",
      "aliases": ["potassium nitrate", "e251", "e252"]
    },
    "polysorbate 60": {
      "risk_level": "MODERATE",
      "function": "Synthetic Ethoxylated Emulsifier",
      "health_impact": "Ethylene-oxide derived surfactant that impairs intestinal barrier mucus integrity and may carry trace 1,4-dioxane manufacturing impurities.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: E435 Strictly Capped (Group ADI 25 mg/kg)",
      "verdict": "CAUTION. Synthetic surfactant emulsifier associated with gut barrier stress.",
      "citation_source": "EFSA Re-evaluation of Polysorbates (E 432-436)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/4152",
      "aliases": ["polyoxyethylene sorbitan monostearate", "tween 60", "e435"]
    },
    "carboxymethylcellulose": {
      "risk_level": "MODERATE",
      "function": "Synthetic Cellulose Emulsifier & Thickener",
      "health_impact": "Randomized human feeding trial demonstrated CMC reduces gut microbiome diversity, depletes beneficial short-chain fatty acids, and thins the inner colonic mucus layer.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E466 (Barred from infant formula)",
      "verdict": "CAUTION. Human trial confirms gut microbiome and mucus barrier disruption.",
      "citation_source": "Gastroenterology (2022) Human CMC Feeding Study",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/34774538/",
      "aliases": ["cellulose gum", "sodium carboxymethylcellulose", "cmc", "e466"]
    },
    "datem": {
      "risk_level": "MODERATE",
      "function": "Synthetic Dough Conditioner & Emulsifier",
      "health_impact": "Diacetyl tartaric acid esters of mono- and diglycerides; chronic high-dose animal studies showed myocardial fibrosis and adrenal changes; marker of ultra-processed commercial bread.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E472e (Re-evaluated with strict purity limits)",
      "verdict": "CAUTION. Industrial dough conditioner found in ultra-processed breads.",
      "citation_source": "EFSA Re-evaluation of DATEM (E 472e)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/6032",
      "aliases": ["diacetyl tartaric acid esters of mono and diglycerides", "e472e"]
    },
    "propylene glycol": {
      "risk_level": "MODERATE",
      "function": "Petroleum-Derived Solvent & Humectant",
      "health_impact": "Synthetic flavor carrier and moisture binder; excessive cumulative intake can burden renal and metabolic clearance, especially in children.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E1520 Strictly Limited (Banned in infant foods)",
      "verdict": "CAUTION. Industrial solvent carrier strictly capped in Europe.",
      "citation_source": "EFSA Re-evaluation of Propane-1,2-diol (E 1520)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/5235",
      "aliases": ["1 2 propanediol", "e1520"]
    },
    "aspartame": {
      "risk_level": "MODERATE",
      "function": "Artificial Dipeptide Sweetener",
      "health_impact": "Classified by IARC (2023) as Group 2B (possibly carcinogenic to humans); metabolizes into phenylalanine (unsafe in PKU), aspartic acid, and methanol.",
      "regulatory_status": "🇺🇸 USA: Legal (PKU warning) | 🇪🇺 EU: E951 | 🌍 WHO/IARC: Group 2B",
      "verdict": "CAUTION. WHO/IARC Group 2B possible carcinogen.",
      "citation_source": "WHO / IARC Aspartame Hazard Assessment (2023)",
      "citation_url": "https://www.who.int/news/item/14-07-2023-aspartame-hazard-and-risk-assessment-results-released",
      "aliases": ["nutrasweet", "equal", "e951"]
    },
    "sucralose": {
      "risk_level": "MODERATE",
      "function": "Chlorinated Artificial Sweetener",
      "health_impact": "Randomized human trials (Cell 2022) found sucralose alters gut microbiota and impairs glycemic tolerance; high-heat baking generates toxic chloropropanols.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: E955 (Under EFSA thermal stability review)",
      "verdict": "CAUTION. Chlorinated sweetener linked to impaired glycemic response.",
      "citation_source": "Cell (2022): Personalized Microbiome-Driven Effects of Non-Nutritive Sweeteners",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/35987213/",
      "aliases": ["splenda", "e955"]
    },
    "saccharin": {
      "risk_level": "MODERATE",
      "function": "Synthetic Sulfonamide Sweetener",
      "health_impact": "Human feeding trials demonstrated microbiome-mediated glucose intolerance; sulfonamide chemical structure may trigger reactions in sulfa-sensitive individuals.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: E954 Restricted ADI",
      "verdict": "CAUTION. Impairs glycemic tolerance via gut microbiome shifts.",
      "citation_source": "Cell (2022): Non-Nutritive Sweeteners & Glycemic Response",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/35987213/",
      "aliases": ["sodium saccharin", "calcium saccharin", "sweet n low", "e954"]
    },
    "neotame": {
      "risk_level": "MODERATE",
      "function": "Ultra-Potent Synthetic Sweetener",
      "health_impact": "Up to 13,000x sweeter than sugar; recent epithelial toxicology research showed neotame disrupts intestinal tight junctions and increases bacterial pathogen virulence.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: E961 Restricted",
      "verdict": "CAUTION. Emerging gut barrier permeability concern.",
      "citation_source": "Frontiers in Nutrition / PubMed (2024)",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/38659971/",
      "aliases": ["newtame", "e961"]
    },
    "sulfites": {
      "risk_level": "HIGH",
      "function": "Chemical Preservative & Anti-Browning Agent",
      "health_impact": "Can trigger severe bronchospasm, wheezing, and anaphylactoid reactions in sulfite-sensitive asthmatics; degrades dietary thiamine (Vitamin B1).",
      "regulatory_status": "🇺🇸 USA: Banned on fresh produce (>10 ppm label required) | 🇪🇺 EU: Mandatory Allergen (E220-E228)",
      "verdict": "HIGH ALERT FOR ASTHMATICS. Mandatory top allergen in Europe.",
      "citation_source": "EFSA Follow-up Assessment of Sulfur Dioxide & Sulfites (E 220-228)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/7594",
      "aliases": ["sodium metabisulfite", "potassium metabisulfite", "sulfur dioxide", "sodium sulfite", "sodium bisulfite", "potassium bisulfite", "e220", "e221", "e222", "e223", "e224"]
    },
    "phosphoric acid": {
      "risk_level": "MODERATE",
      "function": "Inorganic Cola Acidulant",
      "health_impact": "Delivers highly absorbable inorganic phosphate linked to elevated FGF-23, calcium-phosphorus imbalance, lower bone mineral density, dental enamel erosion, and kidney strain.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E338 (Strict Group Phosphate ADI 40 mg/kg)",
      "verdict": "CAUTION. Inorganic phosphate load stresses bone and renal mineral balance.",
      "citation_source": "EFSA Re-evaluation of Phosphoric Acid & Phosphates (E 338-452)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/5674",
      "aliases": ["orthophosphoric acid", "e338"]
    },
    "partially hydrogenated oil": {
      "risk_level": "CRITICAL",
      "function": "Industrial Trans Fat Shortening",
      "health_impact": "Artificial trans fatty acids raise LDL, suppress protective HDL, ignite endothelial inflammation, and sharply elevate coronary heart disease mortality.",
      "regulatory_status": "🇺🇸 USA: FDA GRAS Revoked (2018) | 🇪🇺 EU: Capped <2% | 🌍 WHO: Global Elimination",
      "verdict": "AVOID COMPLETELY. No safe level of industrial trans fat exists.",
      "citation_source": "FDA Final Determination Regarding Partially Hydrogenated Oils",
      "citation_url": "https://www.fda.gov/food/food-additives-petitions/trans-fat",
      "aliases": ["partially hydrogenated soybean oil", "partially hydrogenated vegetable oil", "partially hydrogenated palm oil", "partially hydrogenated cottonseed oil", "trans fat"]
    },
    "interesterified oil": {
      "risk_level": "MODERATE",
      "function": "Chemically Rearranged Trans-Fat Replacement",
      "health_impact": "Enzymatically or chemically rearranged triglycerides; controlled human feeding trials observed unfavorable LDL/HDL ratios and higher fasting glucose compared to natural fats.",
      "regulatory_status": "🇺🇸 USA: Legal (No front-label disclosure) | 🇪🇺 EU: Legal",
      "verdict": "CAUTION. Industrial replacement fat with emerging cardiometabolic concerns.",
      "citation_source": "Nutrition & Metabolism / PubMed Human Trial",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/17229315/",
      "aliases": ["interesterified soybean oil", "interesterified vegetable oil", "interesterified palm oil", "interesterified fat"]
    },
    "sodium acid pyrophosphate": {
      "risk_level": "MODERATE",
      "function": "Inorganic Phosphate Leavening & Chelator",
      "health_impact": "Over 90% absorbed as inorganic phosphate; cumulative dietary phosphate additives elevate parathyroid hormone and correlate with vascular calcification and kidney strain.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E450(i) (Strict Group Phosphate ADI)",
      "verdict": "CAUTION. Hidden inorganic phosphate additive in frozen and baked goods.",
      "citation_source": "EFSA Re-evaluation of Phosphates (E 450)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/5674",
      "aliases": ["disodium pyrophosphate", "sapp", "e450", "e450i"]
    },
    "sodium tripolyphosphate": {
      "risk_level": "MODERATE",
      "function": "Industrial Meat & Seafood Moisture Binder",
      "health_impact": "Retains artificial water weight in processed meats/seafood while adding concentrated inorganic phosphate associated with endothelial dysfunction and renal mineral overload.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E451(i) (Strict Group Phosphate ADI)",
      "verdict": "CAUTION. Inorganic phosphate water-binder common in processed meats.",
      "citation_source": "EFSA Re-evaluation of Triphosphates (E 451)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/5674",
      "aliases": ["pentasodium triphosphate", "stpp", "sodium triphosphate", "e451"]
    },
    "sodium aluminum phosphate": {
      "risk_level": "HIGH",
      "function": "Aluminum-Based Leavening & Melting Salt",
      "health_impact": "Contributes bioavailable dietary aluminum; EFSA warns many consumers already exceed the tolerable weekly intake (1 mg/kg bw/wk) for neurotoxic and bone-accumulating aluminum.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: E541 Strictly Restricted (Banned in most foods)",
      "verdict": "AVOID. Unnecessary source of bioavailable dietary aluminum.",
      "citation_source": "EFSA Safety of Aluminium from Dietary Intake",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/754",
      "aliases": ["sodium aluminum sulfate", "salp", "e541", "e521"]
    },
    "potassium iodate": {
      "risk_level": "HIGH",
      "function": "Oxidizing Flour Dough Conditioner",
      "health_impact": "Powerful oxidizing agent that can deliver excessive iodine disrupting thyroid homeostasis; prohibited as a flour improver in Europe, the UK, and Canada.",
      "regulatory_status": "🇺🇸 USA: Legal (<0.0075%) | 🇪🇺 EU: BANNED | 🇬🇧 UK: BANNED | 🇨🇦 CA: BANNED",
      "verdict": "AVOID. Flour oxidizer banned in Europe, UK, and Canada.",
      "citation_source": "EFSA Scientific Opinion on Dietary Reference Values for Iodine",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/3660",
      "aliases": ["e917"]
    },
    "propyl gallate": {
      "risk_level": "MODERATE",
      "function": "Synthetic Phenolic Lipid Antioxidant",
      "health_impact": "Petroleum-derived fat preservative frequently combined with BHA/BHT; exhibits estrogenic signaling in vitro and allergic contact sensitization.",
      "regulatory_status": "🇺🇸 USA: Legal (<0.02%) | 🇪🇺 EU: E310 Strictly Restricted",
      "verdict": "CAUTION. Synthetic lipid preservative often paired with BHA/BHT.",
      "citation_source": "EFSA Re-evaluation of Propyl Gallate (E 310)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/3642",
      "aliases": ["e310"]
    },
    "sodium erythorbate": {
      "risk_level": "LOW/MODERATE",
      "function": "Synthetic Meat Curing Accelerator",
      "health_impact": "Synthetic stereoisomer of ascorbic acid used almost exclusively alongside sodium nitrite to speed industrial meat curing; marker of WHO Group 1 processed meat.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E316 (Restricted to cured meats & fish)",
      "verdict": "LIMIT. Industrial processed-meat curing accelerator.",
      "citation_source": "EFSA Re-evaluation of Erythorbic Acid & Sodium Erythorbate (E 315-316)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/4360",
      "aliases": ["erythorbic acid", "isoascorbic acid", "e316", "e315"]
    }
  },
  deceptive_ingredients: {
    "citric acid": {
      "risk_level": "LOW/MODERATE",
      "function": "Acidulant & Preservative",
      "origin": "99% Manufactured via Aspergillus niger (black mold) fermentation on corn glucose.",
      "health_impact": "Potential systemic inflammatory reactions in mold-sensitive individuals.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E330",
      "verdict": "MISLEADING. Industrial mold fermentation, not lemon juice.",
      "citation_source": "NIH: Manufactured Citric Acid & Inflammatory Reactions",
      "citation_url": "https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6097542/",
      "aliases": ["manufactured citric acid", "e330"]
    },
    "ascorbic acid": {
      "risk_level": "LOW",
      "function": "Synthetic Vitamin C Isolate & Preservative",
      "origin": "Synthesized from GMO corn dextrose via hydrogenation and acetone Reichstein process.",
      "health_impact": "Lacks bioflavonoids, tyrosinase, and whole-food Vitamin C complex cofactors.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E300",
      "verdict": "SYNTHETIC ISOLATE. Not whole-food Vitamin C.",
      "citation_source": "ACS: Reichstein Process Industrial Synthesis",
      "citation_url": "https://www.acs.org/content/acs/en/education/whatischemistry/landmarks/republic-of-science-reichstein.html",
      "aliases": ["sodium ascorbate", "e300"]
    },
    "natural flavors": {
      "risk_level": "UNKNOWN",
      "function": "Proprietary Flavor Complex",
      "origin": "Lab-distilled aromatic chemicals plus up to 80% propylene glycol, BHA, or solvent carriers.",
      "health_impact": "Opaque non-disclosed chemical mixture engineered for hyper-palatability.",
      "regulatory_status": "🇺🇸 USA: 21 CFR 501.22 Loophole | 🇪🇺 EU: Reg. 1334/2008 Restricted",
      "verdict": "OPAQUE. Can hide dozens of undisclosed carrier chemicals.",
      "citation_source": "Code of Federal Regulations Title 21 § 501.22",
      "citation_url": "https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfcfr/cfrsearch.cfm?fr=501.22",
      "aliases": ["natural flavor", "natural flavoring"]
    },
    "refined seed oils": {
      "risk_level": "MODERATE",
      "function": "Industrial Frying & Emulsion Lipid",
      "origin": "Hexane-solvent extracted, caustic refined, bleached, and high-heat deodorized (RBD) seeds.",
      "health_impact": "Excessive linoleic acid (Omega-6) oxidizes into 4-HNE lipid peroxides linked to mitochondrial dysfunction.",
      "regulatory_status": "🇺🇸 USA: Legal | 🇪🇺 EU: Legal",
      "verdict": "CAUTION. High-Omega-6 RBD industrial seed oil.",
      "citation_source": "BMJ Open Heart: Omega-6 Linoleic Acid & Coronary Artery Disease",
      "citation_url": "https://openheart.bmj.com/content/5/2/e000898",
      "aliases": ["canola oil", "soybean oil", "vegetable oil", "corn oil", "cottonseed oil", "safflower oil", "sunflower oil"]
    },
    "maltodextrin": {
      "risk_level": "MODERATE",
      "function": "Bulking Agent & Carrier Powder",
      "origin": "Enzymatically hydrolyzed GMO corn, rice, or potato starch.",
      "health_impact": "Glycemic index of 110–136 (higher than table sugar), spiking insulin and promoting E. coli biofilm adhesion.",
      "regulatory_status": "🇺🇸 USA: Classified as Complex Carb (not Sugar) | 🇪🇺 EU: Legal",
      "verdict": "MISLEADING. Spikes blood glucose faster than pure sucrose.",
      "citation_source": "PLOS ONE: Maltodextrin Impairs Cellular Anti-Bacterial Responses",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/23251500/",
      "aliases": ["corn maltodextrin", "resistant maltodextrin"]
    },
    "silicon dioxide": {
      "risk_level": "LOW/MODERATE",
      "function": "Anti-Caking Nanoparticle Agent",
      "origin": "Synthetic fumed or precipitated amorphous silica.",
      "health_impact": "Contains nano-sized silica particles under ongoing EFSA gastrointestinal accumulation review.",
      "regulatory_status": "🇺🇸 USA: Legal (<2%) | 🇪🇺 EU: E551 (Under Re-Evaluation)",
      "verdict": "INDUSTRIAL FLOW AGENT. Check nanoparticle exposure.",
      "citation_source": "EFSA Re-evaluation of Silicon Dioxide (E 551)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/5088",
      "aliases": ["silica", "e551"]
    },
    "mono and diglycerides": {
      "risk_level": "MODERATE",
      "function": "Synthetic Emulsifier & Anti-Staling Agent",
      "origin": "Synthesized from refined vegetable oils and glycerol; FDA exempts them from trans-fat labeling despite potential residual trans isomers.",
      "health_impact": "Large NutriNet-Santé prospective cohort (BMJ 2023) linked higher E471 intake to increased cardiovascular disease risk.",
      "regulatory_status": "🇺🇸 USA: GRAS (Trans-Fat Label Exempt) | 🇪🇺 EU: E471",
      "verdict": "CAUTION. Emulsifier linked to cardiovascular risk and hidden trans isomers.",
      "citation_source": "BMJ (2023): Food Additive Emulsifiers & Risk of Cardiovascular Disease",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/37673430/",
      "aliases": ["mono- and diglycerides", "monoglycerides", "diglycerides", "mono and diglycerides of fatty acids", "e471"]
    },
    "erythritol": {
      "risk_level": "MODERATE",
      "function": "Fermented Sugar Alcohol Sweetener",
      "origin": "Produced via yeast fermentation of hydrolyzed corn glucose.",
      "health_impact": "Cleveland Clinic clinical studies (Nature Medicine 2023) linked elevated circulating erythritol to heightened platelet reactivity and major adverse cardiovascular events.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E968 (Laxative warning >10%)",
      "verdict": "CAUTION. Emerging thrombosis and platelet hyperreactivity signal.",
      "citation_source": "Nature Medicine (2023): The Artificial Sweetener Erythritol & Cardiovascular Event Risk",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/36849732/",
      "aliases": ["e968"]
    },
    "sorbitol": {
      "risk_level": "LOW/MODERATE",
      "function": "Hydrogenated Sugar Alcohol (Polyol)",
      "origin": "Produced by catalytic hydrogenation of corn-derived glucose or maltose.",
      "health_impact": "Poorly absorbed osmotic FODMAP polyol that triggers gas, cramping, bloating, and osmotic diarrhea; maltitol still elevates blood glucose substantially.",
      "regulatory_status": "🇺🇸 USA: GRAS (Laxative label >50g/day) | 🇪🇺 EU: E420 / E965 (Mandatory warning >10%)",
      "verdict": "LIMIT. Common GI distress trigger hidden in sugar-free and keto snacks.",
      "citation_source": "EFSA Scientific Opinion on Sugar Alcohols (Polyols)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/2076",
      "aliases": ["maltitol", "maltitol syrup", "sorbitol syrup", "mannitol", "xylitol", "e420", "e965", "e421"]
    },
    "monosodium glutamate": {
      "risk_level": "LOW/MODERATE",
      "function": "Excitatory Umami Flavor Enhancer",
      "origin": "Produced via industrial bacterial fermentation of starch/molasses into purified free L-glutamate salt.",
      "health_impact": "Engineered to amplify hyper-palatability in ultra-processed snacks; triggers headaches, flushing, or palpitations in glutamate-sensitive individuals.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E621 (Strict Group ADI 30 mg/kg bw/day)",
      "verdict": "LIMIT. Ultra-processed palatability enhancer capped in Europe.",
      "citation_source": "EFSA Re-evaluation of Glutamic Acid & Glutamates (E 620-625)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/4910",
      "aliases": ["msg", "glutamic acid", "e621"]
    },
    "autolyzed yeast extract": {
      "risk_level": "LOW/MODERATE",
      "function": "Hidden Free-Glutamate Flavor Enhancer",
      "origin": "Enzymatically lysed yeast cells liberating concentrated free glutamic acid without triggering an 'MSG' label.",
      "health_impact": "Delivers functionally identical free glutamates and tyramine; relevant for glutamate/migraine sensitivity and MAOI medication interactions.",
      "regulatory_status": "🇺🇸 USA: Legal (No 'MSG' declaration required) | 🇪🇺 EU: Legal",
      "verdict": "MISLEADING. Clean-label disguise for concentrated free glutamates.",
      "citation_source": "FDA Questions and Answers on Monosodium Glutamate (MSG)",
      "citation_url": "https://www.fda.gov/food/food-additives-petitions/questions-and-answers-monosodium-glutamate-msg",
      "aliases": ["yeast extract", "hydrolyzed vegetable protein", "hydrolyzed soy protein", "hydrolyzed corn protein", "disodium inosinate", "disodium guanylate", "e627", "e631"]
    },
    "artificial flavors": {
      "risk_level": "MODERATE",
      "function": "Synthetic Petrochemical Flavoring Blend",
      "origin": "Chemically synthesized aroma compounds derived from petroleum or coal-tar precursors in undisclosed solvent carriers.",
      "health_impact": "Formulated to override natural satiety signals in nutrient-poor ultra-processed foods while shielding exact chemical ingredients as trade secrets.",
      "regulatory_status": "🇺🇸 USA: 21 CFR 101.22 Trade Secret | 🇪🇺 EU: Positive List Restricted (Reg. 1334/2008)",
      "verdict": "OPAQUE. Synthetic aroma chemicals shielded from consumer disclosure.",
      "citation_source": "FDA Food Additive Status List",
      "citation_url": "https://www.fda.gov/food/food-additives-petitions/food-additive-status-list",
      "aliases": ["artificial flavor", "artificial flavoring", "artificial flavorings"]
    },
    "refined palm oil": {
      "risk_level": "MODERATE",
      "function": "High-Heat Refined Tropical Lipid",
      "origin": "Refined, bleached, and deodorized above 200°C, generating genotoxic 3-MCPD and glycidyl fatty acid esters.",
      "health_impact": "High saturated palmitic acid load combined with thermal refining contaminants strictly capped in the European Union.",
      "regulatory_status": "🇺🇸 USA: Legal (No 3-MCPD limit) | 🇪🇺 EU: Strict 3-MCPD & Glycidyl Ester Legal Limits",
      "verdict": "CAUTION. Thermal refining forms 3-MCPD and glycidyl ester contaminants.",
      "citation_source": "EFSA Update on 3-MCPD & Glycidyl Esters in Refined Vegetable Oils",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/5083",
      "aliases": ["palm oil", "palm kernel oil", "palm olein", "fractionated palm oil"]
    },
    "dextrose": {
      "risk_level": "LOW/MODERATE",
      "function": "High-Glycemic Refined Glucose Sugar",
      "origin": "Pure D-glucose enzymatically hydrolyzed from industrial corn starch.",
      "health_impact": "Glycemic index of ~100 driving rapid blood sugar and insulin spikes; commonly used as a disguised added sugar in deli meats, seasonings, and baked goods.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: Legal (Counts toward free sugars)",
      "verdict": "MISLEADING. Disguised pure glucose with maximum glycemic impact.",
      "citation_source": "WHO Guideline: Sugars Intake for Adults and Children",
      "citation_url": "https://www.who.int/publications/i/item/9789241549028",
      "aliases": ["dextrose monohydrate", "glucose syrup", "d-glucose"]
    },
    "corn syrup solids": {
      "risk_level": "MODERATE",
      "function": "Dehydrated Industrial Glucose Syrup",
      "origin": "Spray-dried hydrolyzed corn starch concentrated into a nearly 100% high-glycemic carbohydrate powder.",
      "health_impact": "Spikes postprandial blood glucose and insulin rapidly while masking added sugars in creamers, infant formulas, and snack mixes.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: Legal (Glucose Syrup Powder)",
      "verdict": "MISLEADING. Concentrated dehydrated corn sugar disguised as solids.",
      "citation_source": "WHO Guideline: Free Sugars & Metabolic Health",
      "citation_url": "https://www.who.int/publications/i/item/9789241549028",
      "aliases": ["corn syrup", "dried glucose syrup", "glucose syrup solids", "dehydrated corn syrup"]
    },
    "xanthan gum": {
      "risk_level": "LOW/MODERATE",
      "function": "Bacterial Polysaccharide Thickener",
      "origin": "Fermented from corn, soy, or wheat sugars using Xanthomonas campestris bacteria.",
      "health_impact": "High intake exerts osmotic/fermentable laxative effects (bloating and gas) and is prohibited in infant formula due to necrotizing enterocolitis reports.",
      "regulatory_status": "🇺🇸 USA: GRAS (FDA warns against infant thickener use) | 🇪🇺 EU: E415 (Restricted in infant foods)",
      "verdict": "LIMIT. Industrial stabilizer that can trigger bloating in sensitive guts.",
      "citation_source": "EFSA Re-evaluation of Xanthan Gum (E 415)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/4909",
      "aliases": ["e415"]
    },
    "guar gum": {
      "risk_level": "LOW/MODERATE",
      "function": "Processed Galactomannan Stabilizer",
      "origin": "Milled endosperm of guar beans used to mimic creamy texture in ultra-processed dairy alternatives and sauces.",
      "health_impact": "Elevated doses trigger abdominal distension, flatulence, and IBS flare-ups; classic NOVA Group 4 texture stabilizer.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E412 (Infant food safety re-evaluation)",
      "verdict": "LIMIT. Fermentable stabilizer associated with GI bloating at high intake.",
      "citation_source": "EFSA Re-evaluation of Guar Gum (E 412)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/4669",
      "aliases": ["e412"]
    },
    "sodium stearoyl lactylate": {
      "risk_level": "MODERATE",
      "function": "Synthetic Dough & Cream Emulsifier",
      "origin": "Chemically esterified from stearic acid, lactic acid, and sodium hydroxide.",
      "health_impact": "Human fecal microbiome studies indicate SSL markedly reduces beneficial butyrate-producing bacteria (Lachnospiraceae) and shifts pro-inflammatory taxa.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E481 (Strict ADI 22 mg/kg bw/day)",
      "verdict": "CAUTION. Synthetic emulsifier linked to beneficial gut flora depletion.",
      "citation_source": "Microbiome / PubMed: Dietary Emulsifier SSL Alters Human Gut Microbiota",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/32843052/",
      "aliases": ["calcium stearoyl lactylate", "ssl", "e481", "e482"]
    },
    "modified food starch": {
      "risk_level": "LOW/MODERATE",
      "function": "Chemically Cross-Linked Industrial Starch",
      "origin": "Corn, wheat, or tapioca starch treated with acids, alkalis, or phosphorus oxychloride to withstand factory retorting.",
      "health_impact": "Rapidly digested refined starch stripped of natural fiber and micronutrients; signature marker of NOVA Group 4 ultra-processed foods.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E1404-E1452 (Numbered chemical additive)",
      "verdict": "ULTRA-PROCESSED MARKER. Chemically treated filler starch.",
      "citation_source": "EFSA Re-evaluation of Modified Starches (E 1404-1452)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/4911",
      "aliases": ["modified corn starch", "modified cornstarch", "modified tapioca starch", "modified potato starch", "e1422", "e1442"]
    },
    "soy lecithin": {
      "risk_level": "LOW",
      "function": "Solvent-Extracted Phospholipid Emulsifier",
      "origin": "Degumming byproduct of hexane-extracted soybean oil, commonly from conventional GMO soy.",
      "health_impact": "Generally well tolerated at trace levels, though it indicates industrial emulsification and requires soy allergen awareness for sensitive consumers.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: E322 (Mandatory soy allergen declaration)",
      "verdict": "PROCESSING MARKER. Mild emulsifier; verify organic/sunflower source if soy-sensitive.",
      "citation_source": "EFSA Re-evaluation of Lecithins (E 322)",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/4742",
      "aliases": ["soybean lecithin", "e322"]
    },
    "invert sugar": {
      "risk_level": "MODERATE",
      "function": "Hydrolyzed Free Fructose/Glucose Syrup",
      "origin": "Sucrose chemically or enzymatically split into free glucose and free fructose to prevent crystallization.",
      "health_impact": "Metabolically mirrors high-fructose corn syrup with rapid hepatic fructose uptake and glycemic spikes, often used to split added sugars across labels.",
      "regulatory_status": "🇺🇸 USA: GRAS | 🇪🇺 EU: Legal (Counts as free sugars)",
      "verdict": "MISLEADING. Disguised free-fructose sweetener functionally similar to HFCS.",
      "citation_source": "WHO Guideline: Sugars Intake for Adults and Children",
      "citation_url": "https://www.who.int/publications/i/item/9789241549028",
      "aliases": ["invert sugar syrup", "inverted sugar", "cane invert syrup"]
    },
    "enriched bleached flour": {
      "risk_level": "LOW/MODERATE",
      "function": "Chemically Bleached Refined Grain",
      "origin": "Wheat flour stripped of fiber-rich bran and germ, bleached with chlorine gas or benzoyl peroxide, and fortified with synthetic folic acid.",
      "health_impact": "Produces rapid glycemic excursions without natural grain phytonutrients; flour bleaching agents are prohibited across the European Union.",
      "regulatory_status": "🇺🇸 USA: Bleaching Legal | 🇪🇺 EU: Chlorine & Benzoyl Peroxide Bleaching BANNED",
      "verdict": "LIMIT. Chemically bleached refined flour banned in European baking.",
      "citation_source": "EFSA Safety Assessment of Flour Treatment Agents",
      "citation_url": "https://www.efsa.europa.eu/en/efsajournal/pub/1025",
      "aliases": ["bleached enriched flour", "bleached wheat flour", "bleached flour"]
    }
  },
  nutrient_blockers: [
    {
      "pair": ["calcium", "iron"],
      "type": "Divalent Mineral Absorption Blocker",
      "mechanism": "Calcium directly inhibits divalent metal transporter 1 (DMT1), blocking both heme and non-heme iron uptake by up to 50%.",
      "advice": "Separate high-calcium dairy/fortified foods and iron-rich meals by at least 2 hours.",
      "citation_source": "American Journal of Clinical Nutrition",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/21462112/"
    },
    {
      "pair": ["oxalate", "calcium"],
      "type": "Chelation Absorption Blocker",
      "mechanism": "Oxalic acid binds ionized calcium in the gut lumen to form insoluble calcium oxalate crystals.",
      "advice": "Pair raw high-oxalate greens (spinach/beet greens) with steaming or fermenting to improve mineral bioavailability.",
      "citation_source": "American Journal of Clinical Nutrition: Calcium Bioavailability",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/3318357/"
    },
    {
      "pair": ["phytic acid", "zinc"],
      "type": "Phytate Mineral Chelation",
      "mechanism": "Inositol hexaphosphate (phytate) in unfermented bran/legumes chelates zinc and iron into non-absorbable complexes.",
      "advice": "Choose sprouted, soaked, or sourdough-fermented grains to activate endogenous phytase.",
      "citation_source": "Molecular Nutrition & Food Research",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/19708094/"
    },
    {
      "pair": ["caffeine", "iron"],
      "type": "Polyphenol/Tannin Chelation",
      "mechanism": "Chlorogenic acid and tannins bind non-heme iron in the digestive tract, reducing absorption by 60–90%.",
      "advice": "Wait 60 minutes after iron-rich meals before consuming coffee, black tea, or caffeinated beverages.",
      "citation_source": "American Journal of Clinical Nutrition",
      "citation_url": "https://pubmed.ncbi.nlm.nih.gov/6837473/"
    }
  ]
};

export const SAMPLE_QUOTES = [
  "Let food be thy medicine and medicine be thy food. - Hippocrates",
  "Every time you eat is an opportunity to nourish your body.",
  "Your body is a temple, keep it pure.",
  "Small changes in ingredients lead to big changes in health.",
  "The greatest wealth is health. - Virgil",
  "Take care of your body. It's the only place you have to live. - Jim Rohn",
  "Don't eat anything your great-grandmother wouldn't recognize as food. - Michael Pollan"
];

export const WELLNESS_TIPS = [
  "Tip: A 10-minute walk after meals helps regulate blood sugar levels.",
  "Tip: Hydration is key. Drink a glass of water before every meal.",
  "Tip: Try the 80/20 rule: 80% whole foods, 20% fun foods.",
  "Tip: Combining protein with carbs helps sustain energy longer.",
  "Tip: Strength training twice a week boosts metabolism significantly.",
  "Tip: Mindful eating reduces overeating. Put your fork down between bites."
];

export const LEGAL_DISCLAIMER_TEXT = `
## LEGAL DISCLAIMER & LIABILITY NOTICE

**PRODUCT:** Health-In-Check
**OWNER/AUTHOR:** Chad Willingham

### 1. NO MEDICAL ADVICE (NOT A MEDICAL DEVICE)
The content, analysis, reports, fitness suggestions, meal plans, and food–medication interaction checks generated by this application are for **INFORMATIONAL AND EDUCATIONAL PURPOSES ONLY**.

Health-In-Check is **NOT a medical device** and does **NOT** diagnose, treat, cure, or prevent any disease or medical condition. It is not a doctor, nutritionist, pharmacist, or healthcare professional. Never disregard professional medical advice or delay in seeking it because of something you have read on this application.

### 2. AI-ASSISTED ANALYSIS & THIRD-PARTY AI DISCLOSURE
This system utilizes artificial intelligence (**Google Gemini API**) and Optical Character Recognition (OCR) to analyze submitted food labels, meal photos, and ingredient lists.
*   **Data Shared with Google Gemini API:** To generate personalized reports, your submitted food image/ingredient text and the active profile's wellness fields (health goal, self-reported allergies, medications, and disliked foods) are sent over encrypted HTTPS to Google Gemini API. Your email address and account password are never sent to Gemini.
*   **Errors May Occur:** AI and OCR may misidentify ingredients, miss allergens, or provide incomplete chemical data due to blur, lighting, or model limitations.
*   **Not Exhaustive:** The absence of a warning does not guarantee safety.
*   **Regulatory Variance:** Laws regarding ingredients vary by country; this app may not reflect the specific regulations of your jurisdiction.

### 3. ALLERGIES & FOOD–MEDICATION NOTES
*   **Critical Risk:** You must **ALWAYS** physically verify the ingredient label on the product packaging. Do not rely solely on the app's analysis for allergy management.
*   **Medication Notes:** The food–medication interaction checker is an educational awareness tool only. It does not cover all drugs, dosages, or clinical factors. Always consult your physician or pharmacist before combining foods with medication.

### 4. USE AT YOUR OWN RISK & RELEASE OF LIABILITY
By using this application, you explicitly acknowledge and agree that:
1.  You assume full responsibility for any dietary, fitness, or health decisions made based on this data.
2.  **Chad Willingham (The Owner)** and any associated developers or entities are **NOT LIABLE** for any direct, indirect, incidental, consequential, or special damages arising out of or in any way connected with your access to or use of this application.
3.  This includes, but is not limited to, damages for personal injury, allergic reactions, medical complications, wrongful death, or data loss.

### 5. PROPRIETARY RIGHTS
The specific architecture, multi-agent orchestration, and logic flows are the proprietary intellectual property of Chad Willingham. Unauthorized reproduction is prohibited.
`;
