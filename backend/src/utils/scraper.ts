import axios from 'axios';
import * as cheerio from 'cheerio';
import { logger } from './logger';
import { FreelanceJob } from '../types/freelance';
import { DropshippingProduct } from '../types/dropshipping';
import { DEFAULT_USER_ID } from '../config/constants';

const THROTTLE_MS = 2000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ─── Robots.txt cache ────────────────────────────────────────
const robotsCache = new Map<string, string>();

async function fetchRobotsTxt(baseUrl: string): Promise<string> {
  if (robotsCache.has(baseUrl)) return robotsCache.get(baseUrl)!;
  try {
    const res = await axios.get(`${baseUrl}/robots.txt`, { timeout: 5000 });
    robotsCache.set(baseUrl, res.data as string);
    return res.data as string;
  } catch {
    return '';
  }
}

function isAllowed(robotsTxt: string, path: string): boolean {
  if (!robotsTxt) return true;
  const lines = robotsTxt.split('\n');
  let inUserAgent = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.toLowerCase().startsWith('user-agent:')) {
      const agent = trimmed.split(':')[1]?.trim();
      inUserAgent = agent === '*' || agent === 'edith-bot';
    }
    if (inUserAgent && trimmed.toLowerCase().startsWith('disallow:')) {
      const disallowed = trimmed.split(':')[1]?.trim();
      if (disallowed && path.startsWith(disallowed)) return false;
    }
  }
  return true;
}

// ─── Upwork mock scraper (demo) ───────────────────────────────
async function scrapeUpworkJobs(): Promise<Partial<FreelanceJob>[]> {
  await sleep(THROTTLE_MS);
  // In production: use Puppeteer stealth or official API
  // Demo returns realistic mock data
  const mockJobs: Partial<FreelanceJob>[] = [
    {
      sourcePlatform: 'upwork',
      externalId: `upwork-${Date.now()}-1`,
      title: 'Full-Stack React/Node Developer for E-commerce Platform',
      description: 'We need an experienced developer to build a scalable e-commerce platform with React frontend, Node.js backend, and PostgreSQL database. Must have experience with Stripe integration and real-time features.',
      budgetMin: 2000,
      budgetMax: 5000,
      clientRating: 4.8,
      tags: ['react', 'nodejs', 'postgresql', 'stripe', 'typescript'],
      status: 'new',
    },
    {
      sourcePlatform: 'upwork',
      externalId: `upwork-${Date.now()}-2`,
      title: 'SEO Content Writer – Technology Niche (Long-form Articles)',
      description: 'Looking for an experienced SEO writer to produce 10 long-form articles per month on technology topics. Articles should be 2000–3000 words, well-researched, and optimised for target keywords.',
      budgetMin: 500,
      budgetMax: 1500,
      clientRating: 4.9,
      tags: ['seo', 'content-writing', 'technology', 'long-form'],
      status: 'new',
    },
    {
      sourcePlatform: 'upwork',
      externalId: `upwork-${Date.now()}-3`,
      title: 'UI/UX Designer for Mobile App Redesign',
      description: 'We are redesigning our mobile banking app and need a talented UI/UX designer. Must have experience with fintech design, Figma, and user testing.',
      budgetMin: 1500,
      budgetMax: 3000,
      clientRating: 4.7,
      tags: ['ui-ux', 'mobile', 'figma', 'fintech'],
      status: 'new',
    },
  ];
  return mockJobs;
}

// ─── Fiverr mock scraper (demo) ───────────────────────────────
async function scrapeFiverrJobs(): Promise<Partial<FreelanceJob>[]> {
  await sleep(THROTTLE_MS);
  return [
    {
      sourcePlatform: 'fiverr',
      externalId: `fiverr-${Date.now()}-1`,
      title: 'Professional Logo Design for Tech Startup',
      description: 'Need a modern, minimalist logo for a SaaS startup in the HR-tech space. Should work in colour and black/white.',
      budgetMin: 150,
      budgetMax: 500,
      tags: ['logo', 'design', 'branding', 'startup'],
      status: 'new',
    },
    {
      sourcePlatform: 'fiverr',
      externalId: `fiverr-${Date.now()}-2`,
      title: 'Video Editing – YouTube Channel (20 min episodes)',
      description: 'Looking for a skilled video editor for a weekly tech YouTube channel. Must handle colour grading, motion graphics, and audio sync.',
      budgetMin: 200,
      budgetMax: 600,
      tags: ['video-editing', 'youtube', 'motion-graphics'],
      status: 'new',
    },
  ];
}

// ─── AliExpress mock scraper (demo) ──────────────────────────
async function scrapeAliExpressProducts(): Promise<Partial<DropshippingProduct>[]> {
  await sleep(THROTTLE_MS);
  return [
    {
      source: 'aliexpress',
      name: 'Magnetic LED Night Light – Touch Sensor',
      description: 'Rechargeable USB magnetic LED night light with touch sensor. Perfect for bedrooms, closets, and hallways.',
      costPrice: 3.5,
      targetSellPrice: 19.99,
      category: 'home-decor',
      trendingScore: 87,
      images: ['https://placeholder.com/product1.jpg'],
    },
    {
      source: 'aliexpress',
      name: 'Portable Mini Projector – 1080P HD',
      description: 'Ultra-compact 1080P projector with built-in speaker. Connects via HDMI, USB, and Bluetooth.',
      costPrice: 45,
      targetSellPrice: 149.99,
      category: 'electronics',
      trendingScore: 92,
      images: ['https://placeholder.com/product2.jpg'],
    },
    {
      source: 'aliexpress',
      name: 'Self-Watering Plant Pots Set (3-pack)',
      description: 'Modern ceramic-look self-watering pots with visible water reservoir.',
      costPrice: 8,
      targetSellPrice: 34.99,
      category: 'garden',
      trendingScore: 79,
      images: ['https://placeholder.com/product3.jpg'],
    },
  ];
}

// ─── TikTok trending mock ─────────────────────────────────────
async function scrapeTikTokTrending(): Promise<Partial<DropshippingProduct>[]> {
  await sleep(THROTTLE_MS);
  return [
    {
      source: 'tiktok',
      name: 'Galaxy Projector Star Light',
      description: 'TikTok viral galaxy projector with moving stars, cloud effects, and music sync.',
      costPrice: 12,
      targetSellPrice: 49.99,
      category: 'home-decor',
      trendingScore: 96,
      images: ['https://placeholder.com/product4.jpg'],
    },
    {
      source: 'tiktok',
      name: 'Acrylic Nail Kit – Press-On',
      description: 'Professional-quality press-on nail kit with 500+ designs. Trending with 12M+ TikTok views.',
      costPrice: 5,
      targetSellPrice: 24.99,
      category: 'beauty',
      trendingScore: 94,
      images: ['https://placeholder.com/product5.jpg'],
    },
  ];
}

// ─── Toptal mock scraper (demo) ───────────────────────────────
async function scrapeToptalJobs(): Promise<Partial<FreelanceJob>[]> {
  await sleep(THROTTLE_MS);
  return [
    {
      sourcePlatform: 'toptal',
      externalId: `toptal-${Date.now()}-1`,
      title: 'Senior AI Engineer – LLM Integration & RAG Architecture',
      description: 'We require a senior AI architect to design and deploy an enterprise-grade RAG pipeline. Experience with LangChain/LlamaIndex, vector databases (Pinecone/Milvus), and fine-tuning open-source LLMs is essential.',
      budgetMin: 8000,
      budgetMax: 15000,
      clientRating: 5.0,
      tags: ['ai-consulting', 'llm', 'rag', 'vector-db', 'python'],
      status: 'new',
    },
    {
      sourcePlatform: 'toptal',
      externalId: `toptal-${Date.now()}-2`,
      title: 'Lead Frontend Architect (Next.js & Server Components)',
      description: 'Looking for a Lead Frontend Engineer to overhaul our SaaS dashboard. Deep expertise in React 19, Next.js App Router, TailwindCSS, and performance tuning (Core Web Vitals) required.',
      budgetMin: 6000,
      budgetMax: 12000,
      clientRating: 4.9,
      tags: ['web-dev', 'nextjs', 'typescript', 'tailwind', 'react'],
      status: 'new',
    },
  ];
}

// ─── Contra mock scraper (demo) ───────────────────────────────
async function scrapeContraJobs(): Promise<Partial<FreelanceJob>[]> {
  await sleep(THROTTLE_MS);
  return [
    {
      sourcePlatform: 'contra',
      externalId: `contra-${Date.now()}-1`,
      title: 'Brand Designer for Web3 Gaming Studio',
      description: 'Seeking a creative brand designer to build our visual identity from scratch. Deliverables include logo, brand book, social media templates, and marketing assets.',
      budgetMin: 2500,
      budgetMax: 5000,
      clientRating: 4.8,
      tags: ['design', 'branding', 'figma', 'web3', 'illustration'],
      status: 'new',
    },
    {
      sourcePlatform: 'contra',
      externalId: `contra-${Date.now()}-2`,
      title: 'Technical Copywriter for Developer Tools Startup',
      description: 'We need a technical writer to create clear, engaging blog posts, documentation guides, and landing page copy explaining our API orchestrator. Ideal for dev-turned-writers.',
      budgetMin: 1500,
      budgetMax: 3500,
      clientRating: 4.9,
      tags: ['content', 'technical-writing', 'copywriting', 'api'],
      status: 'new',
    },
  ];
}

// ─── PeoplePerHour mock scraper (demo) ─────────────────────────
async function scrapePeoplePerHourJobs(): Promise<Partial<FreelanceJob>[]> {
  await sleep(THROTTLE_MS);
  return [
    {
      sourcePlatform: 'peopleperhour',
      externalId: `peopleperhour-${Date.now()}-1`,
      title: 'E-commerce SEO Audit and Action Plan',
      description: 'Our Shopify store has suffered a traffic drop. We need a comprehensive technical SEO audit, keyword gap analysis, and a prioritization checklist to regain rankings.',
      budgetMin: 400,
      budgetMax: 1000,
      clientRating: 4.7,
      tags: ['seo', 'shopify', 'technical-seo', 'audit'],
      status: 'new',
    },
    {
      sourcePlatform: 'peopleperhour',
      externalId: `peopleperhour-${Date.now()}-2`,
      title: 'Explainer Video Editing & Motion Graphics',
      description: 'Need a professional editor to polish a 2-minute SaaS product overview video. Involves adding screenshots, animations, transitions, and royalty-free background audio.',
      budgetMin: 300,
      budgetMax: 800,
      clientRating: 4.6,
      tags: ['video', 'video-editing', 'motion-graphics', 'after-effects'],
      status: 'new',
    },
  ];
}

// ─── Freelancer mock scraper (demo) ───────────────────────────
async function scrapeFreelancerJobs(): Promise<Partial<FreelanceJob>[]> {
  await sleep(THROTTLE_MS);
  return [
    {
      sourcePlatform: 'freelancer',
      externalId: `freelancer-${Date.now()}-1`,
      title: 'Wordpress Speed Optimization and Technical Fixes',
      description: 'We need a developer to optimize our corporate website. Load time is currently over 6 seconds. Need image compression, caching configuration, and database cleanup.',
      budgetMin: 200,
      budgetMax: 500,
      clientRating: 4.8,
      tags: ['web-dev', 'wordpress', 'php', 'performance'],
      status: 'new',
    },
    {
      sourcePlatform: 'freelancer',
      externalId: `freelancer-${Date.now()}-2`,
      title: 'Data Entry Specialist for E-commerce Inventory',
      description: 'Looking for a detail-oriented individual to copy product details, images, and pricing from supplier sheets to our Shopify store. Around 500 products to upload.',
      budgetMin: 150,
      budgetMax: 300,
      clientRating: 4.7,
      tags: ['data', 'data-entry', 'shopify', 'excel'],
      status: 'new',
    },
  ];
}

// ─── Public API ───────────────────────────────────────────────
export async function scrapeFreelanceJobs(platforms: string[] = ['upwork', 'fiverr', 'toptal', 'contra', 'peopleperhour', 'freelancer']): Promise<Partial<FreelanceJob>[]> {
  const results: Partial<FreelanceJob>[] = [];

  for (const platform of platforms) {
    try {
      if (platform === 'upwork') {
        const jobs = await scrapeUpworkJobs();
        results.push(...jobs);
      } else if (platform === 'fiverr') {
        const jobs = await scrapeFiverrJobs();
        results.push(...jobs);
      } else if (platform === 'toptal') {
        const jobs = await scrapeToptalJobs();
        results.push(...jobs);
      } else if (platform === 'contra') {
        const jobs = await scrapeContraJobs();
        results.push(...jobs);
      } else if (platform === 'peopleperhour') {
        const jobs = await scrapePeoplePerHourJobs();
        results.push(...jobs);
      } else if (platform === 'freelancer') {
        const jobs = await scrapeFreelancerJobs();
        results.push(...jobs);
      }
      logger.info({ platform, count: results.length }, 'Platform scraped');
    } catch (err) {
      logger.error({ err, platform }, 'Scraping error for platform');
    }
  }

  return results;
}

export async function scrapeDropshippingProducts(sources: string[] = ['aliexpress', 'tiktok']): Promise<Partial<DropshippingProduct>[]> {
  const results: Partial<DropshippingProduct>[] = [];

  for (const source of sources) {
    try {
      if (source === 'aliexpress') {
        const products = await scrapeAliExpressProducts();
        results.push(...products);
      } else if (source === 'tiktok') {
        const products = await scrapeTikTokTrending();
        results.push(...products);
      }
      logger.info({ source, count: results.length }, 'Source scraped');
    } catch (err) {
      logger.error({ err, source }, 'Scraping error for source');
    }
  }

  return results;
}
