import { z } from 'zod';

/** 源应用静态证据中的八个基础赛道，加上复刻应用已有三类兼容值。 */
export const categoryKeys = [
  'story', 'novel', 'knowledge',
  'character_story', 'health_book', 'traditional_culture', 'picture_book',
  'ecommerce', 'chicken_soup', 'folk_story', 'general_story',
] as const;
export const categorySchema = z.enum(categoryKeys);
export type Category = z.infer<typeof categorySchema>;

export const categoryLabels: Record<Category, string> = {
  story: '故事解说', novel: '小说推文', knowledge: '知识解说',
  character_story: '人物故事', health_book: '健康图书', traditional_culture: '传统文化', picture_book: '绘本故事',
  ecommerce: '电商带货', chicken_soup: '心灵鸡汤', folk_story: '民间故事', general_story: '通用故事',
};

export const categoryExamples: Record<Category, string> = {
  story: '清晨，城市还未醒来。\n他推开那扇熟悉的门，发现桌上多了一封没有署名的信。\n有些故事，就从一个意外开始。',
  novel: '她在旧书里，找到一张十年前的车票。\n背面只有一句话：如果重来一次，你还会赴约吗？\n窗外，最后一班列车缓缓进站。',
  knowledge: '为什么日落时，天空常常变成红色？\n阳光穿过更厚的大气层，短波长的蓝光更容易被散射。\n到达我们眼中的光，便以红色和橙色为主。',
  character_story: '他用十年时间，把一间小店做成了城市地标。\n真正改变命运的，往往是无人看见时仍然坚持的选择。',
  health_book: '睡眠不仅影响精神状态，也会影响记忆整理。\n规律作息和适量运动，是阅读健康建议时最容易执行的起点。',
  traditional_culture: '一件器物往往承载着一段地方记忆。\n从纹样、材料到使用方式，都能看见传统如何留在日常生活里。',
  picture_book: '小狐狸在雨后的森林里寻找一颗发光的种子。\n它遇见伙伴后，终于明白分享会让光变得更亮。',
  ecommerce: '这款收纳盒适合放在书桌和衣柜之间。\n先看尺寸，再看分区设计，三步就能把零散物品整理好。',
  chicken_soup: '你不需要在今天解决所有问题。\n先完成眼前最小的一步，路会在行动中慢慢变清楚。',
  folk_story: '老人说，山口的风每年都会带来一个新故事。\n村里的孩子沿着石阶走上去，发现传说藏在一盏旧灯里。',
  general_story: '一封迟到的信改变了两个人的周末计划。\n他们沿着河岸走到黄昏，也重新想起了最初的约定。',
};
