import { Builder, By, until } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';

import Sellers from './dbController.js'; // Імпорт класа з методами

////////////////////////
//Використання функцій//
////////////////////////

 // Функція повертає користувача якого треба перевірити, тут нічо не треба передавати, метод сам знає що йому треба робити і якого продавця повернути
const { seller_id, wb_link } = await Sellers.getNullStatusSeller() // При використанні додати перевірку if(!seller_id && !wb_link) return
// Цю функцію треба використати там де отримується строка з Google Sheets



// Функція повертає true або false в залежності від того чи вдалось обновити дані чи ні
const updateResult = await Sellers.updateSellerData(
    seller_id /* id продавця повертає попередня функція */, 
    status /* truen або false : активний або ні */, 
    category /* тип string */
  ); // В залежності від статусу показати правильне повідомлення
// Цю функцію треба використати там де видаляється повідомлення з Google Sheets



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
  options.addArguments('--window-size=800,800')
  return new Builder().forBrowser('chrome').setChromeOptions(options).build();
}

async function checkProductAvailability(driver, url) {
  try {
    await driver.get(url);
    let totalItems = 0;

    // Проверяем количество товаров
    try {
      const totalItemsElement = await driver.wait(
        until.elementLocated(By.css('span[data-link*="pagerModel.totalItems"]')),
        60000
      );
      await driver.sleep(1000);
      totalItems = parseInt(await totalItemsElement.getText().replace(/\D/g, ''), 10) || 0;
    } catch {}

    if (totalItems < 5) return { unavailable: true, categories: [] };
    
    let categories = [];

    // Открываем категории
    try {
      const categoryButton = await driver.wait(
        until.elementLocated(By.css('.dropdown-filter__btn.dropdown-filter__btn--xsubject')),
        1000
      );
      await driver.executeScript("arguments[0].scrollIntoView({block: 'center'});", categoryButton);
      await categoryButton.click();
            console.log(`Категории: ${categories.join(', ')}`);
      await driver.sleep(250);
      
      const categoryElements = await driver.findElements(By.css('.checkbox-with-text__text'));
      categories = await Promise.all(categoryElements.map(async el => await el.getText()));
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
    const sellers = await db.query('SELECT * FROM test');
    for (const seller of sellers.rows) {
      const { wb_id, wb_link } = seller;
      if (!wb_link) continue;
      console.log(`Проверяем: ${wb_link}`);
      const { unavailable, categories } = await checkProductAvailability(driver, wb_link);

      if (unavailable) {
        // await db.query('INSERT INTO deleted_data SELECT * FROM test WHERE wb_id = $1', [wb_id]);
        // await db.query('DELETE FROM test WHERE wb_id = $1', [wb_id]);
        console.log(`Удалено из test и добавлено в deleted_data: ${wb_id}`);
      } else if (categories.length > 0) {
        await db.query('UPDATE test SET categories = $1 WHERE wb_id = $2', [categories.join(', '), wb_id]);
        console.log(`Обновлены категории для: ${wb_id}`);
      }
    }
  } catch (error) {
    console.error('Ошибка:', error);
  } finally {
    await driver.quit();
    await db.end();
  }
}

processDatabase().catch(console.error);
