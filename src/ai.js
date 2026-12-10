// Распознавание фраз и чеков через Claude API.
// Работает, только если задан ANTHROPIC_API_KEY. Без ключа фразы разбирает src/parse.js,
// а фото чеков недоступны.
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';

const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';

export const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY);

let client;
const getClient = () => (client ??= new Anthropic());

// Категории семья может менять, поэтому схемы ответа строятся под текущий список.
// categories: { expense: ['Продукты', ...], income: ['Зарплата', ...] }
const quickSchema = (categories) => z.object({
  entries: z.array(z.object({
    type: z.enum(['expense', 'income']),
    amount: z.number().describe('Сумма, положительное число, например 2.5'),
    category: z.enum([...new Set([...categories.expense, ...categories.income])]),
    note: z.string().describe('Короткое описание в именительном падеже, с заглавной буквы: «Пиво», «Такси до работы»'),
    date: z.string().nullable().describe('Дата YYYY-MM-DD, если названа в фразе («вчера»), иначе null'),
  })),
});

const receiptSchema = (categories) => z.object({
  is_receipt: z.boolean().describe('false, если на фото не чек и не счёт'),
  store: z.string().describe('Название магазина/заведения, или пустая строка'),
  date: z.string().nullable().describe('Дата покупки YYYY-MM-DD, если видна'),
  total: z.number().describe('Итоговая сумма к оплате'),
  category: z.enum(categories.expense).describe('Самая подходящая категория для всего чека'),
  items: z.array(z.object({ name: z.string(), price: z.number() })).describe('Позиции чека: название и итоговая цена позиции'),
});

const categoriesHelp = (c) => `Категории расходов: ${c.expense.join(', ')}.
Категории доходов: ${c.income.join(', ')}.
Расходу ставь только категорию расходов, доходу — только категорию доходов. Если ничего не подходит — «Другое».`;

function checkStop(response) {
  if (response.stop_reason === 'refusal') throw new Error('ИИ отказался обработать запрос');
  if (response.stop_reason === 'max_tokens') throw new Error('Ответ ИИ оборвался');
  if (!response.parsed_output) throw new Error('ИИ вернул неожиданный ответ');
  return response.parsed_output;
}

// «запиши 2,50 пива и хлеб 1,20» -> [{...}, {...}]
export async function parseQuickAI(text, today, categories) {
  const response = await getClient().messages.parse({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: 'low', format: zodOutputFormat(quickSchema(categories)) },
    system: `Ты помощник семейного бюджета. Пользователь голосом или текстом диктует траты и доходы.
Разбери фразу на записи. Сегодня ${today}. ${categoriesHelp(categories)}
Правила: «две пятьдесят» = 2.50; «2 евро 50 центов» = 2.50; зарплата, аванс, «получил», «пришло» — доход, остальное — расход.
Если в фразе несколько покупок с разными суммами — сделай несколько записей. Если суммы нет — верни пустой список.`,
    messages: [{ role: 'user', content: text }],
  });
  return checkStop(response).entries.filter((e) => e.amount > 0);
}

export async function parseReceiptAI(imageBase64, mediaType, today, categories) {
  const response = await getClient().messages.parse({
    model: MODEL,
    max_tokens: 8000,
    output_config: { effort: 'low', format: zodOutputFormat(receiptSchema(categories)) },
    system: `Ты распознаёшь кассовые чеки для семейного бюджета. Сегодня ${today}.
Найди итоговую сумму (ИТОГ / TOTAL / К ОПЛАТЕ / SUMMA), магазин, дату и позиции.
Скидки учитывай в цене позиции. Если дата не видна — null. ${categoriesHelp(categories)}`,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mediaType, data: imageBase64 } },
        { type: 'text', text: 'Распознай этот чек.' },
      ],
    }],
  });
  return checkStop(response);
}
