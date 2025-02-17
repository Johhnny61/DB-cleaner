const puppeteer = require('puppeteer');

async function findSitekey(page) {
  try {
    // Увеличиваем время ожидания
    await page.waitForSelector('iframe[src*="recaptcha"]', { timeout: 15000 });

    // Проверим глобальные переменные на наличие sitekey
    const sitekeyFromGlobal = await page.evaluate(() => {
      if (window && window.grecaptcha) {
        return window.grecaptcha.getSitekey();
      }
      return null;
    });

    if (sitekeyFromGlobal) {
      console.log('Найден sitekey через глобальную переменную: ', sitekeyFromGlobal);
      return sitekeyFromGlobal;
    } else {
      console.log('sitekey не найден через глобальную переменную.');
    }

    // Попытка поиска в скриптах
    const sitekeyFromScript = await page.evaluate(() => {
      const scripts = Array.from(document.scripts);
      for (let script of scripts) {
        const text = script.innerText || script.textContent;
        const match = text.match(/"sitekey":"(.*?)"/);
        if (match) {
          return match[1];
        }
      }
      return null;
    });

    if (sitekeyFromScript) {
      console.log('Найден sitekey в скриптах: ', sitekeyFromScript);
      return sitekeyFromScript;
    } else {
      console.log('sitekey не найден в скриптах.');
    }

    // Пробуем слушать ответы на запросы сети
    const responses = [];
    page.on('response', response => {
      if (response.url().includes('recaptcha')) {
        responses.push(response);
      }
    });

    // Пробуем получить данные с сайта
    await page.goto(page.url(), { waitUntil: 'domcontentloaded' });

    for (let response of responses) {
      const responseBody = await response.text();
      const sitekey = responseBody.match(/"sitekey":"(.*?)"/);
      if (sitekey) {
        console.log('Найден sitekey в ответе сети:', sitekey[1]);
        return sitekey[1];
      }
    }

    console.log('sitekey не найден в ответах сети.');

  } catch (error) {
    console.error('Ошибка при поиске sitekey:', error);
  }

  console.log('sitekey не найден!');
  return null;
}

// Функция для тестирования на конкретном URL
async function testFindSitekey(url) {
  const browser = await puppeteer.launch();
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded' });

  const sitekey = await findSitekey(page); // Ищем sitekey
  console.log('Найденный sitekey:', sitekey);

  await browser.close();
}

// Запуск через командную строку
if (require.main === module) {
  const url = process.argv[2]; // URL передается как аргумент
  if (url) {
    testFindSitekey(url).catch(console.error);
  } else {
    console.log('Пожалуйста, укажите URL в командной строке.');
  }
}

module.exports = {
  findSitekey
};
