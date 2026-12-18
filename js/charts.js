// Chart.js is loaded globally by index.html before the app module starts.
import { formatMoney } from "./utils.js";

let categoryChart = null;
let trendChart = null;

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function chartTextColor() {
  return getComputedStyle(document.documentElement).getPropertyValue("--color-text").trim() || "#F3F5F9";
}

function chartBorderColor() {
  return getComputedStyle(document.documentElement).getPropertyValue("--color-border").trim() || "#1E3A63";
}

// Draw or replace the category doughnut, keeping colors consistent with the list.
export function drawCategoryChart(breakdown, currency) {
  const canvas = document.querySelector("#category-chart");
  if (!canvas || !globalThis.Chart) {
    return;
  }
  categoryChart?.destroy();
  const textColor = chartTextColor();

  categoryChart = new globalThis.Chart(canvas, {
    type: "doughnut",
    data: {
      labels: breakdown.map((item) => item.label),
      datasets: [{
        data: breakdown.map((item) => item.total),
        backgroundColor: breakdown.map((item) => item.color),
        borderColor: "#12294A",
        borderWidth: 3,
        hoverOffset: 6,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      font: { family: "Manrope", size: 12 },
      cutout: "68%",
      animation: prefersReducedMotion() ? false : { duration: 500 },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#07142A",
          titleColor: textColor,
          bodyColor: textColor,
          borderColor: chartBorderColor(),
          borderWidth: 1,
          cornerRadius: 10,
          padding: 12,
          titleFont: { family: "Manrope", size: 12, weight: "700" },
          bodyFont: { family: "Manrope", size: 12 },
          callbacks: { label: (context) => ` ${context.label}: ${formatMoney(context.parsed, currency)}` },
        },
      },
    },
  });
}

// Draw or replace the grouped month chart with readable, formatted tooltips.
export function drawTrendChart(trend, currency) {
  const canvas = document.querySelector("#trend-chart");
  if (!canvas || !globalThis.Chart) {
    return;
  }
  trendChart?.destroy();
  const textColor = chartTextColor();
  const borderColor = chartBorderColor();

  trendChart = new globalThis.Chart(canvas, {
    type: "bar",
    data: {
      labels: trend.map((item) => item.label),
      datasets: [
        {
          label: "Income",
          data: trend.map((item) => item.income),
          backgroundColor: "#3DDC97",
          borderRadius: 7,
          borderSkipped: false,
        },
        {
          label: "Expenses",
          data: trend.map((item) => item.expenses),
          backgroundColor: "#FF6B6B",
          borderRadius: 7,
          borderSkipped: false,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      font: { family: "Manrope", size: 12 },
      animation: prefersReducedMotion() ? false : { duration: 500 },
      interaction: { intersect: false, mode: "index" },
      plugins: {
        legend: {
          labels: {
            color: textColor,
            usePointStyle: true,
            pointStyle: "circle",
            boxWidth: 8,
            font: { family: "Manrope", size: 12 },
          },
        },
        tooltip: {
          backgroundColor: "#07142A",
          titleColor: textColor,
          bodyColor: textColor,
          borderColor,
          borderWidth: 1,
          cornerRadius: 10,
          padding: 12,
          titleFont: { family: "Manrope", size: 12, weight: "700" },
          bodyFont: { family: "Manrope", size: 12 },
          callbacks: { label: (context) => formatMoney(context.parsed.y, currency) },
        },
      },
      scales: {
        x: {
          ticks: { color: textColor, font: { family: "Manrope", size: 11 } },
          grid: { display: false },
          border: { color: borderColor },
        },
        y: {
          beginAtZero: true,
          ticks: {
            color: textColor,
            font: { family: "Manrope", size: 11 },
            callback: (value) => formatMoney(value, currency),
          },
          grid: { color: `${borderColor}99` },
          border: { display: false },
        },
      },
    },
  });
}

// Destroy chart objects when the reports page is no longer needed.
export function clearCharts() {
  categoryChart?.destroy();
  trendChart?.destroy();
  categoryChart = null;
  trendChart = null;
}

// Ask existing charts to fit their container when the Reports section becomes visible.
export function resizeCharts() {
  categoryChart?.resize();
  trendChart?.resize();
}
