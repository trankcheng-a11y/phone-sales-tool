export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return res.status(500).json({ error: 'API Key 未配置' });

  const { image1, image2 } = req.body;
  if (!image1 || !image2) return res.status(400).json({ error: '请上传两张图片' });

  const parseImage = (dataUrl) => {
    const [header, data] = dataUrl.split(',');
    const mime = header.split(':')[1].split(';')[0];
    return { mime, data };
  };

  const img1 = parseImage(image1);
  const img2 = parseImage(image2);

  const PROMPT = `你是一个手机销售门店的信息提取助手。我会给你两张图片：
图1是手机盒子背面标签，图2是OPPO体验店销售票据。

请严格按照以下规则提取信息，并以JSON格式返回，不要有任何其他内容：

规则：
1. 串码 = 图1中的IMEI1（纯数字）
2. 订单ID = 图2中的"零售单号"
3. 型号 = 图2中商品名称完整文字（表格里的商品名称字段，完整抄写，去掉换行）
4. 结算开票金额 = 图2中的"金额"（纯数字，保留两位小数）
5. 客户实际支付金额 = 结算开票金额 × 0.85（保留两位小数）
6. 专项补贴款 = 结算开票金额 - 客户实际支付金额（保留两位小数）
7. 销售日期 = 图2"下单时间"中的月日，格式为"X月X日"
8. 国补开票备注 = 按如下固定格式拼接：
   "型号: [型号代码] 69码: [69码] IMEI1: [IMEI1] IMEI2: [IMEI2] SN: [SN码] 政府补贴金额: [专项补贴款精确值]"
   - 型号代码：商品名称中的字母+数字型号，如PLR110
   - 69码：图1条形码下方数字，去除空格
   - IMEI1、IMEI2、SN码均来自图1
   - 政府补贴金额 = 专项补贴款精确值（保留两位小数，不取整）

只返回JSON，不要任何markdown：
{
  "串码": "",
  "订单ID": "",
  "型号": "",
  "客户实际支付金额": "",
  "结算开票金额": "",
  "销售日期": "",
  "专项补贴款": "",
  "国补开票备注": ""
}`;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-opus-4-5',
        max_tokens: 1024,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: img1.mime, data: img1.data } },
            { type: 'image', source: { type: 'base64', media_type: img2.mime, data: img2.data } },
            { type: 'text', text: PROMPT }
          ]
        }]
      })
    });

    const data = await response.json();
    if (data.error) throw new Error(data.error.message);

    const text = data.content.map(b => b.text || '').join('');
    const clean = text.replace(/```json|```/g, '').trim();
    const result = JSON.parse(clean);
    res.status(200).json({ success: true, data: result });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
}
