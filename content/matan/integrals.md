# Таблица основных неопределённых интегралов с выводами

## I. Интеграл степенной функции

### \(\displaystyle \int x^n \, dx = \frac{x^{n+1}}{n+1} + C \quad (n \neq -1)\)

**Вывод:**
Формула следует напрямую из правила дифференцирования степенной функции. Действительно, производная правой части равна подынтегральной функции:
\[
\left( \frac{x^{n+1}}{n+1} \right)' = \frac{1}{n+1} \cdot (n+1)x^{n+1-1} = x^n.
\]
Случай \(n = -1\) выделен отдельно, так как при \(n = -1\) знаменатель обращается в ноль, и первообразной является логарифм (см. следующий пункт).

---

## II. Интеграл обратной пропорциональности

### \(\displaystyle \int \frac{dx}{x} = \ln|x| + C \quad (x \neq 0)\)

**Вывод:**
Рассмотрим два случая.
1.  При \(x > 0\) имеем \(|x| = x\), и производная \(\ln x\) равна \(1/x\).
2.  При \(x < 0\) имеем \(|x| = -x\). Тогда по правилу дифференцирования сложной функции:
    \[
    (\ln(-x))' = \frac{1}{-x} \cdot (-1) = \frac{1}{x}.
    \]
В обоих случаях производная \(\ln|x|\) равна \(1/x\), что и требовалось доказать.

---

## III. Интеграл арктангенса (общий случай)

### \(\displaystyle \int \frac{dx}{a^2 + x^2} = \frac{1}{a} \operatorname{arctg} \frac{x}{a} + C \quad (a \neq 0)\)

**Вывод:**
Вынесем \(a^2\) из знаменателя:
\[
\int \frac{dx}{a^2 + x^2} = \frac{1}{a^2} \int \frac{dx}{1 + \left(\frac{x}{a}\right)^2}.
\]
Сделаем замену \(t = \frac{x}{a}\), тогда \(dt = \frac{dx}{a}\), откуда \(dx = a \, dt\):
\[
\frac{1}{a^2} \int \frac{a \, dt}{1 + t^2} = \frac{1}{a} \int \frac{dt}{1 + t^2}.
\]
Это табличный интеграл, равный \(\operatorname{arctg} t + C\). Возвращаясь к \(x\), получаем:
\[
\frac{1}{a} \operatorname{arctg} \frac{x}{a} + C.
\]

---

## IV. Интеграл арктангенса (частный случай)

### \(\displaystyle \int \frac{dx}{1 + x^2} = \operatorname{arctg} x + C \quad \text{или} \quad -\operatorname{arcctg} x + C\)

**Вывод:**
Это частный случай предыдущей формулы при \(a = 1\):
\[
\int \frac{dx}{1 + 1^2 \cdot x^2} = \frac{1}{1} \operatorname{arctg} \frac{x}{1} + C = \operatorname{arctg} x + C.
\]
Второй вариант ответа получается из тождества \(\operatorname{arctg} x + \operatorname{arcctg} x = \frac{\pi}{2}\). Поскольку \(\frac{\pi}{2}\) — константа, её можно включить в произвольную постоянную \(C\).

---

## V. Интеграл логарифма (общий случай)

### \(\displaystyle \int \frac{dx}{a^2 - x^2} = \frac{1}{2a} \ln \left| \frac{a + x}{a - x} \right| + C \quad (a \neq 0)\)

**Вывод:**
Разложим подынтегральную дробь на простейшие:
\[
\frac{1}{a^2 - x^2} = \frac{1}{(a - x)(a + x)} = \frac{1}{2a} \left( \frac{1}{a - x} + \frac{1}{a + x} \right).
\]
Тогда интеграл распадается на два:
\[
\frac{1}{2a} \left( \int \frac{dx}{a - x} + \int \frac{dx}{a + x} \right).
\]
Первый интеграл даёт \(-\ln|a - x|\), второй — \(\ln|a + x|\). Объединяя их, получаем:
\[
\frac{1}{2a} \left( \ln|a + x| - \ln|a - x| \right) + C = \frac{1}{2a} \ln \left| \frac{a + x}{a - x} \right| + C.
\]

---

## VI. Интеграл логарифма (частный случай)

### \(\displaystyle \int \frac{dx}{1 - x^2} = \frac{1}{2} \ln \left| \frac{1 + x}{1 - x} \right| + C\)

**Вывод:**
Это частный случай предыдущей формулы при \(a = 1\):
\[
\int \frac{dx}{1 - x^2} = \frac{1}{2 \cdot 1} \ln \left| \frac{1 + x}{1 - x} \right| + C = \frac{1}{2} \ln \left| \frac{1 + x}{1 - x} \right| + C.
\]

---

## VII. Интеграл, приводящий к логарифму

### \(\displaystyle \int \frac{x \, dx}{a^2 \pm x^2} = \pm \frac{1}{2} \ln |a^2 \pm x^2| + C\)

**Вывод:**
Сделаем замену \(t = a^2 \pm x^2\). Тогда дифференциал \(dt = \pm 2x \, dx\), откуда \(x \, dx = \pm \frac{1}{2} dt\).
Интеграл принимает вид:
\[
\int \frac{x \, dx}{a^2 \pm x^2} = \int \frac{\pm \frac{1}{2} dt}{t} = \pm \frac{1}{2} \int \frac{dt}{t} = \pm \frac{1}{2} \ln|t| + C.
\]
Возвращаясь к \(x\), получаем:
\[
\pm \frac{1}{2} \ln |a^2 \pm x^2| + C.
\]

---

## VIII. Интеграл арксинуса (общий случай)

### \(\displaystyle \int \frac{dx}{\sqrt{a^2 - x^2}} = \arcsin \frac{x}{a} + C \quad (a > 0)\)

**Вывод:**
Вынесем \(a\) из-под корня:
\[
\int \frac{dx}{\sqrt{a^2 - x^2}} = \int \frac{dx}{a \sqrt{1 - \left(\frac{x}{a}\right)^2}} = \frac{1}{a} \int \frac{dx}{\sqrt{1 - \left(\frac{x}{a}\right)^2}}.
\]
Сделаем замену \(t = \frac{x}{a}\), \(dt = \frac{dx}{a}\), \(dx = a \, dt\):
\[
\frac{1}{a} \int \frac{a \, dt}{\sqrt{1 - t^2}} = \int \frac{dt}{\sqrt{1 - t^2}} = \arcsin t + C.
\]
Возвращаясь к \(x\), получаем:
\[
\arcsin \frac{x}{a} + C.
\]

---

## IX. Интеграл арксинуса (частный случай)

### \(\displaystyle \int \frac{dx}{\sqrt{1 - x^2}} = \arcsin x + C \quad \text{или} \quad -\arccos x + C\)

**Вывод:**
Это частный случай предыдущей формулы при \(a = 1\):
\[
\int \frac{dx}{\sqrt{1^2 - x^2}} = \arcsin \frac{x}{1} + C = \arcsin x + C.
\]
Второй вариант ответа получается из тождества \(\arcsin x + \arccos x = \frac{\pi}{2}\). Так как \(\frac{\pi}{2}\) — константа, её можно включить в \(C\).

---

## X. Интеграл, приводящий к логарифму (корень из суммы/разности квадратов)

### \(\displaystyle \int \frac{dx}{\sqrt{x^2 \pm a^2}} = \ln \left| x + \sqrt{x^2 \pm a^2} \right| + C \quad (a > 0)\)

**Вывод:**
Рассмотрим случай со знаком «+». Вынесем \(a\) из-под корня:
\[
\int \frac{dx}{\sqrt{x^2 + a^2}} = \int \frac{dx}{a \sqrt{\left(\frac{x}{a}\right)^2 + 1}} = \frac{1}{a} \int \frac{dx}{\sqrt{\left(\frac{x}{a}\right)^2 + 1}}.
\]
Сделаем замену \(t = \frac{x}{a}\), \(dx = a \, dt\):
\[
\frac{1}{a} \int \frac{a \, dt}{\sqrt{t^2 + 1}} = \int \frac{dt}{\sqrt{t^2 + 1}}.
\]
Это табличный интеграл, равный \(\ln \left| t + \sqrt{t^2 + 1} \right| + C\). Возвращаясь к \(x\), получаем:
\[
\ln \left| \frac{x}{a} + \sqrt{\left(\frac{x}{a}\right)^2 + 1} \right| + C = \ln \left| \frac{x + \sqrt{x^2 + a^2}}{a} \right| + C.
\]
По свойству логарифмов \(\ln \frac{A}{a} = \ln A - \ln a\). Так как \(-\ln a\) — константа, её можно включить в \(C\). Окончательно:
\[
\ln \left| x + \sqrt{x^2 + a^2} \right| + C.
\]
Для случая «−» вывод аналогичен.

---

## XI. Интеграл, приводящий к корню (числитель \(x\))

### \(\displaystyle \int \frac{x \, dx}{\sqrt{a^2 \pm x^2}} = \pm \sqrt{a^2 \pm x^2} + C \quad (a > 0)\)

**Вывод:**
Сделаем замену \(t = a^2 \pm x^2\). Тогда \(dt = \pm 2x \, dx\), откуда \(x \, dx = \pm \frac{1}{2} dt\).
Интеграл принимает вид:
\[
\int \frac{x \, dx}{\sqrt{a^2 \pm x^2}} = \int \frac{\pm \frac{1}{2} dt}{\sqrt{t}} = \pm \frac{1}{2} \int t^{-1/2} \, dt = \pm \frac{1}{2} \cdot \frac{t^{1/2}}{1/2} + C = \pm \sqrt{t} + C.
\]
Возвращаясь к \(x\), получаем:
\[
\pm \sqrt{a^2 \pm x^2} + C.
\]

---

## XII. Интеграл корня из разности квадратов

### \(\displaystyle \int \sqrt{a^2 - x^2} \, dx = \frac{x}{2} \sqrt{a^2 - x^2} + \frac{a^2}{2} \arcsin \frac{x}{a} + C \quad (a > 0)\)

**Вывод:**
Применим тригонометрическую подстановку \(x = a \sin t\), где \(t \in \left[-\frac{\pi}{2}, \frac{\pi}{2}\right]\). Тогда \(dx = a \cos t \, dt\), а \(\sqrt{a^2 - x^2} = \sqrt{a^2 - a^2 \sin^2 t} = a \cos t\) (так как \(\cos t \ge 0\) на выбранном промежутке).
Интеграл преобразуется:
\[
\int \sqrt{a^2 - x^2} \, dx = \int (a \cos t)(a \cos t) \, dt = a^2 \int \cos^2 t \, dt.
\]
Используем формулу понижения степени \(\cos^2 t = \frac{1 + \cos 2t}{2}\):
\[
a^2 \int \frac{1 + \cos 2t}{2} \, dt = \frac{a^2}{2} \left( t + \frac{1}{2} \sin 2t \right) + C.
\]
Так как \(t = \arcsin \frac{x}{a}\), а \(\sin 2t = 2 \sin t \cos t = 2 \cdot \frac{x}{a} \cdot \frac{\sqrt{a^2 - x^2}}{a} = \frac{2x\sqrt{a^2 - x^2}}{a^2}\), получаем:
\[
\frac{a^2}{2} \arcsin \frac{x}{a} + \frac{a^2}{2} \cdot \frac{2x\sqrt{a^2 - x^2}}{a^2} + C = \frac{x}{2} \sqrt{a^2 - x^2} + \frac{a^2}{2} \arcsin \frac{x}{a} + C.
\]

---

## XIII. Интеграл корня из суммы/разности квадратов

### \(\displaystyle \int \sqrt{x^2 \pm a^2} \, dx = \frac{x}{2} \sqrt{x^2 \pm a^2} \pm \frac{a^2}{2} \ln \left| x + \sqrt{x^2 \pm a^2} \right| + C \quad (a > 0)\)

**Вывод:**
Рассмотрим случай со знаком «+». Применим метод интегрирования по частям. Пусть:
\[
u = \sqrt{x^2 + a^2}, \quad dv = dx.
\]
Тогда:
\[
du = \frac{x}{\sqrt{x^2 + a^2}} \, dx, \quad v = x.
\]
По формуле интегрирования по частям \(\int u \, dv = uv - \int v \, du\):
\[
\int \sqrt{x^2 + a^2} \, dx = x \sqrt{x^2 + a^2} - \int \frac{x^2}{\sqrt{x^2 + a^2}} \, dx.
\]
В числителе подынтегральной дроби добавим и вычтем \(a^2\):
\[
x \sqrt{x^2 + a^2} - \int \frac{(x^2 + a^2) - a^2}{\sqrt{x^2 + a^2}} \, dx = x \sqrt{x^2 + a^2} - \int \sqrt{x^2 + a^2} \, dx + a^2 \int \frac{dx}{\sqrt{x^2 + a^2}}.
\]
Обозначим искомый интеграл через \(I\):
\[
I = x \sqrt{x^2 + a^2} - I + a^2 \ln \left| x + \sqrt{x^2 + a^2} \right|.
\]
Перенося \(I\) в левую часть, получаем:
\[
2I = x \sqrt{x^2 + a^2} + a^2 \ln \left| x + \sqrt{x^2 + a^2} \right|,
\]
откуда
\[
I = \frac{x}{2} \sqrt{x^2 + a^2} + \frac{a^2}{2} \ln \left| x + \sqrt{x^2 + a^2} \right| + C.
\]
Для случая «−» вывод аналогичен, но с учётом знака перед логарифмом.

---

## XIV. Интеграл показательной функции

### \(\displaystyle \int a^x \, dx = \frac{a^x}{\ln a} + C \quad (a > 0, \; a \neq 1)\)

**Вывод:**
Формула следует из правила дифференцирования показательной функции. Действительно, производная правой части равна:
\[
\left( \frac{a^x}{\ln a} \right)' = \frac{1}{\ln a} \cdot a^x \ln a = a^x.
\]

---

## XV. Интеграл экспоненты

### \(\displaystyle \int e^x \, dx = e^x + C\)

**Вывод:**
Это частный случай предыдущей формулы при \(a = e\), так как \(\ln e = 1\):
\[
\int e^x \, dx = \frac{e^x}{\ln e} + C = e^x + C.
\]

---

## XVI. Интеграл синуса

### \(\displaystyle \int \sin x \, dx = -\cos x + C\)

**Вывод:**
Формула проверяется дифференцированием правой части:
\[
(-\cos x)' = -(-\sin x) = \sin x.
\]

---

## XVII. Интеграл косинуса

### \(\displaystyle \int \cos x \, dx = \sin x + C\)

**Вывод:**
Формула проверяется дифференцированием правой части:
\[
(\sin x)' = \cos x.
\]

---

## XVIII. Интеграл косеканса в квадрате

### \(\displaystyle \int \frac{dx}{\sin^2 x} = -\operatorname{ctg} x + C\)

**Вывод:**
Формула проверяется дифференцированием правой части:
\[
(-\operatorname{ctg} x)' = -\left(-\frac{1}{\sin^2 x}\right) = \frac{1}{\sin^2 x}.
\]

---

## XIX. Интеграл секанса в квадрате

### \(\displaystyle \int \frac{dx}{\cos^2 x} = \operatorname{tg} x + C\)

**Вывод:**
Формула проверяется дифференцированием правой части:
\[
(\operatorname{tg} x)' = \frac{1}{\cos^2 x}.
\]

---

## XX. Интеграл гиперболического синуса

### \(\displaystyle \int \operatorname{sh} x \, dx = \operatorname{ch} x + C\)

**Вывод:**
По определению \(\operatorname{sh} x = \frac{e^x - e^{-x}}{2}\). Интегрируем:
\[
\int \frac{e^x - e^{-x}}{2} \, dx = \frac{1}{2} \left( e^x - (-e^{-x}) \right) + C = \frac{e^x + e^{-x}}{2} + C = \operatorname{ch} x + C.
\]

---

## XXI. Интеграл гиперболического косинуса

### \(\displaystyle \int \operatorname{ch} x \, dx = \operatorname{sh} x + C\)

**Вывод:**
По определению \(\operatorname{ch} x = \frac{e^x + e^{-x}}{2}\). Интегрируем:
\[
\int \frac{e^x + e^{-x}}{2} \, dx = \frac{1}{2} \left( e^x + (-e^{-x}) \right) + C = \frac{e^x - e^{-x}}{2} + C = \operatorname{sh} x + C.
\]

---

## XXII. Интеграл гиперболического косеканса в квадрате

### \(\displaystyle \int \frac{dx}{\operatorname{sh}^2 x} = -\operatorname{cth} x + C\)

**Вывод:**
Формула проверяется дифференцированием правой части:
\[
(-\operatorname{cth} x)' = -\left(-\frac{1}{\operatorname{sh}^2 x}\right) = \frac{1}{\operatorname{sh}^2 x}.
\]

---

## XXIII. Интеграл гиперболического секанса в квадрате

### \(\displaystyle \int \frac{dx}{\operatorname{ch}^2 x} = \operatorname{th} x + C\)

**Вывод:**
Формула проверяется дифференцированием правой части:
\[
(\operatorname{th} x)' = \frac{1}{\operatorname{ch}^2 x}.
\]