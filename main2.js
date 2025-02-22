import { Builder, By, until } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import pg from 'pg';
import Sellers from './dbController.js'; // Импорт класса с методами

// Подключение к базе данных
const db = new pg.Client({
  user: "postgres",
  host: "turntable.proxy.rlwy.net",
  database: "railway",
  password: "nRnWzcxfoSvnOHcZjXymVTSslFieWlFC",
  port: 31377,
});

await db.connect();

async function setupDriver() {
  const options = new chrome.Options();
  options.addArguments('--disable-blink-features=AutomationControlled');
  options.addArguments('--blink-settings=imagesEnabled=false');
  options.addArguments('--window-size=800,800');
  return new Builder().forBrowser('chrome').setChromeOptions(options).build();
}

async function acceptCookies(driver) {
  try {
    const cookiesButton = await driver.wait(
      until.elementLocated(By.css('.cookies__btn')),
      3000 // Тайм-аут 3 секунды
    );
    await cookiesButton.click();
    console.log('Cookies приняты.');
    await driver.sleep(500);
  } catch (e) {
    // console.log('Cookies уже приняты или кнопка отсутствует.');
  }
}

async function checkProductAvailability(driver, url) {
  try {
    await driver.get(url);
    await acceptCookies(driver);
    
    let categories = [];

    // Проверяем количество товаров
    try {
      const totalItemsElement = await driver.wait(
        until.elementLocated(By.css('span[data-link*="pagerModel.totalItems"]')),
        60000
      );
      await driver.sleep(1000);
      const totalItemsText = await totalItemsElement.getText();
      const totalItems = parseInt(totalItemsText.replace(/\D/g, ''), 10) || 0;
      console.log(`Количество товаров на странице: ${totalItems}`);
      if (totalItems <= 5) {
        return { unavailable: true, categories };
      }
    } catch (e) {
      console.log('Ошибка при получении количества товаров:', e.toString());
      return { unavailable: true, categories: [] };
    }

    // Открываем категории
    try {
      const categoryButton = await driver.wait(
        until.elementLocated(By.css('.dropdown-filter__btn.dropdown-filter__btn--xsubject')),
        1000
      );
      await driver.executeScript("arguments[0].scrollIntoView({block: 'center'});", categoryButton);
    //   await driver.sleep(500); // Небольшая задержка перед кликом
      await categoryButton.click();
      await driver.sleep(250);

      const categoryElements = await driver.findElements(By.css('.checkbox-with-text__text'));
      categories = await Promise.all(categoryElements.map(async (el) => await el.getText()));
      console.log(`Категории: ${categories.join(', ')}`);
    } catch (e) {
      console.log('Не удалось получить категории:', e.toString());
    }

    return { unavailable: false, categories };
  } catch (error) {
    console.error('Ошибка при обработке страницы:', error);
    return { unavailable: true, categories: [] };
  }
}

async function processDatabase() {
  const driver = await setupDriver();
  try {
    let seller; 
    // Цикл while, пока есть продавцы с null статусом
    while (true) {
      const startTime = Date.now(); // Сохраняем время начала обработки

      // Получаем одного продавца с null статусом
      seller = await Sellers.getNullStatusSeller();
      if (!seller) {
        console.log('Нет продавцов для проверки');
        break;
      }

      const { seller_id, wb_link } = seller;
      console.log(`Проверяем продавца: ${wb_link}`);
      const { unavailable, categories } = await checkProductAvailability(driver, wb_link);

      if (unavailable || categories.length < 0) {
        // Если товары отсутствуют, не делаем ничего
        console.log(`Товары не найдены для продавца или нет категорий: ${wb_link}`);
      }

      // Обновляем статус продавца (активен или нет)
      const status = !unavailable; // если товары есть, статус активный
      console.log(categories.length > 0 ? categories.join(', ') : null);
      await Sellers.updateSellerData(seller_id, status, categories.length > 0 ? categories.join(', ') : '');
      console.log(`Обновлены категории и статус для: ${seller_id}`);

      const endTime = Date.now(); // Сохраняем время окончания обработки
      const elapsedTime = (endTime - startTime) / 1000; // Рассчитываем время в секундах
      console.log(`Время обработки продавца: ${elapsedTime} секунд`);
    }
  } catch (error) {
    console.error('Ошибка:', error);
  } finally {
    await driver.quit();
    await db.end();
  }
}

processDatabase().catch(console.error);
