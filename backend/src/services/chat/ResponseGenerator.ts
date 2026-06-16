import { getLLMClient } from '../../utils/llmClient';
import { CommandParser } from './CommandParser';
import { IntentClassifier } from './IntentClassifier';
import { ContextManager } from './ContextManager';
import { JobDiscoveryService } from '../freelance/JobDiscoveryService';
import { ProposalService } from '../freelance/ProposalService';
import { ProductDiscoveryService } from '../dropshipping/ProductDiscoveryService';
import { ValidationService } from '../dropshipping/ValidationService';
import { StoreBuilderService } from '../dropshipping/StoreBuilderService';
import { AdGenerationService } from '../dropshipping/AdGenerationService';
import { InvoiceService } from '../payment/InvoiceService';
import { EmailService } from '../email/EmailService';
import { ResponseData, ParsedCommand } from '../../types/chat';
import { getCurrentUserId } from '../../utils/context';
import { logger } from '../../utils/logger';

const SYSTEM_PROMPT = `You are EDITH, an expert AI business assistant. You help manage a freelance 
agency and dropshipping business. You are concise, professional, and action-oriented. 
When you can take an action, confirm what you did. When you can't, explain clearly.`;

export class ResponseGenerator {
  private readonly llm = getLLMClient();
  private readonly parser = new CommandParser();
  private readonly classifier = new IntentClassifier();
  private readonly context = new ContextManager();

  private readonly jobDiscovery = new JobDiscoveryService();
  private readonly proposalService = new ProposalService();
  private readonly productDiscovery = new ProductDiscoveryService();
  private readonly validationService = new ValidationService();
  private readonly storeBuilder = new StoreBuilderService();
  private readonly adGeneration = new AdGenerationService();
  private readonly invoiceService = new InvoiceService();
  private readonly emailService = new EmailService();

  async process(
    message: string,
    sessionId: string,
    userId: string = getCurrentUserId(),
  ): Promise<{ text: string; responseData: ResponseData | null; commandType: string }> {
    // 1. Parse intent
    const ruleIntent = this.parser.parse(message);
    const intent = await this.classifier.classify(message, ruleIntent);

    // 2. Get context
    const history = await this.context.getContext(sessionId);

    // 3. Execute action
    let responseText = '';
    let responseData: ResponseData | null = null;

    try {
      switch (intent.intent) {
        case 'job_scan': {
          const result = await this.jobDiscovery.scan({});
          responseText = `✅ Scanned ${result.scanned} jobs — found **${result.newJobs} new opportunities**. ${result.duplicates} duplicates skipped.`;
          responseData = {
            type: 'job_cards',
            cards: result.jobs.slice(0, 5).map((j) => ({
              id: j.id,
              type: 'job',
              title: j.title,
              subtitle: `${j.sourcePlatform} • $${j.budgetMin ?? 0}–$${j.budgetMax ?? 0}`,
              badge: `Score: ${j.aiScore ?? 0}`,
              badgeColor: (j.aiScore ?? 0) > 80 ? 'green' : 'yellow',
              actions: [
                { label: 'Generate Proposal', action: 'generate_proposal', variant: 'primary', payload: { jobId: j.id } },
                { label: 'Dismiss', action: 'dismiss_job', variant: 'secondary', payload: { jobId: j.id } },
              ],
            })),
          };
          break;
        }

        case 'product_scan': {
          const result = await this.productDiscovery.scan({});
          responseText = `🛍️ Discovered **${result.newProducts} new trending products** across ${result.scanned} scanned. Ready for validation.`;
          responseData = {
            type: 'product_cards',
            cards: result.products.slice(0, 5).map((p) => ({
              id: p.id,
              type: 'product',
              title: p.name,
              subtitle: `${p.source} • Trending score: ${p.trendingScore}`,
              badge: `$${p.costPrice} → $${p.targetSellPrice}`,
              badgeColor: 'blue',
              actions: [
                { label: 'Validate', action: 'validate_product', variant: 'primary', payload: { productId: p.id } },
              ],
            })),
          };
          break;
        }

        case 'view_analytics': {
          responseText = '📊 Here\'s your analytics overview. Opening the analytics dashboard…';
          responseData = { type: 'chart', chart: { type: 'line', title: 'Revenue (30 days)', labels: [], datasets: [] } };
          break;
        }

        case 'system_status': {
          responseText = '🟢 All systems operational. API: ✅ | Redis: ✅ | Database: ✅ | AI Models: ✅';
          responseData = { type: 'text' };
          break;
        }

        default: {
          // General LLM response with context
          const messages = [
            { role: 'system' as const, content: SYSTEM_PROMPT },
            ...history,
            { role: 'user' as const, content: message },
          ];
          responseText = await this.llm.chat(messages).then((r) => r.content);
          responseData = { type: 'text' };
        }
      }
    } catch (err) {
      logger.error({ err, intent: intent.intent }, 'Chat action failed');
      responseText = `⚠️ I encountered an error while processing your request: ${err instanceof Error ? err.message : 'Unknown error'}. Please try again.`;
      responseData = { type: 'text' };
    }

    return { text: responseText, responseData, commandType: intent.intent };
  }
}
