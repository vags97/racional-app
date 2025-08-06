<template>
  <div class="investment-dashboard">
    <h2>Análisis de Inversiones</h2>

    <div class="filters-container">
      <div class="filter-group">
        <label>Rango de fechas:</label>
        <select v-model="dateRange" @change="updateCharts">
          <option value="7d">Últimos 7 días</option>
          <option value="30d">Últimos 30 días</option>
          <option value="3m">Últimos 3 meses</option>
          <option value="1y">Último año</option>
          <option value="all">Todo el período</option>
        </select>
      </div>

      <div class="filter-group">
        <label>Frecuencia:</label>
        <select v-model="viewPeriod" @change="updateCharts">
          <option value="daily">Diario</option>
          <option value="monthly">Mensual</option>
        </select>
      </div>

      <div class="filter-group">
        <label>Comparar con:</label>
        <select v-model="benchmark" @change="updateBenchmark">
          <option value="none">Ninguno</option>
          <option value="ipc">IPC Chile</option>
          <option value="dolar">Dólar</option>
          <option value="uf">UF</option>
        </select>
      </div>
    </div>

    <div v-if="loading" class="loading-spinner">
      <div class="spinner"></div>
      <p>Cargando datos...</p>
    </div>

    <div v-else-if="error" class="error-message">
      <span class="error-icon">⚠️</span>
      <p>Error: {{ error }}</p>
    </div>

    <div v-else-if="document" class="dashboard-content">
      <div class="main-charts">
        <div class="chart-card">
          <h3>Evolución del Portafolio</h3>
          <canvas ref="portfolioChart"></canvas>
        </div>

        <div class="chart-card">
          <h3>Rentabilidad {{ viewPeriod === 'daily' ? 'Diaria' : 'Mensual' }} (%)</h3>
          <canvas ref="returnsChart"></canvas>
        </div>
      </div>

      <div class="indicators-section">
        <h3 class="section-title">Métricas Clave de Rendimiento</h3>
        
        <div class="indicators-grid">
          <div class="indicator-card">
            <h4>Valor Actual</h4>
            <p class="value">{{ formatCurrency(lastPortfolioValue) }}</p>
            <p class="subtext">Portafolio</p>
          </div>

          <div class="indicator-card">
            <h4>Rentabilidad</h4>
            <p class="value" :class="{'positive': trueReturnPercentage >= 0, 'negative': trueReturnPercentage < 0}">
              {{ formatPercentage(trueReturnPercentage) }}
            </p>
            <p class="subtext">Rendimiento real invertido</p>
          </div>

          <div class="indicator-card">
            <h4>Rentabilidad Portafolio</h4>
            <p class="value" :class="{'positive': truePortafolioPercentage >= 0, 'negative': truePortafolioPercentage < 0}">
              {{ formatPercentage(truePortafolioPercentage) }}
            </p>
            <p class="subtext">Rendimiento Portafolio Periodo</p>
          </div>

          <div class="indicator-card">
            <h4>Aportes</h4>
            <p class="value">{{ formatCurrency(totalContributions) }}</p>
            <p class="subtext">Total invertido</p>
          </div>

          <div class="indicator-card">
            <h4>Rentabilidad Anualizada (CAGR)</h4>
            <p class="value">{{ formatPercentage(annualizedReturn) }}</p>
            <p class="subtext">Considerando aportes</p>
          </div>

          <div class="indicator-card">
            <h4>Ratio de Sharpe</h4>
            <p class="value">{{ sharpeRatio.toFixed(2) }}</p>
            <p class="subtext">Retorno/riesgo</p>
          </div>

          <div class="indicator-card">
            <h4>Volatilidad Anual</h4>
            <p class="value">{{ formatPercentage(annualVolatility) }}</p>
            <p class="subtext">Desviación estándar</p>
          </div>

          <div class="indicator-card">
            <h4>Máx. Drawdown</h4>
            <p class="value negative">{{ formatPercentage(maxDrawdown) }}</p>
            <p class="subtext">Caída máxima</p>
          </div>
        </div>
      </div>

      <div class="simulator-section">
        <h3 class="section-title">Simulador de Inversión</h3>
        <div class="simulator-container">
          <div class="simulator-controls">
            <div class="simulator-input">
              <label>Aporte mensual adicional:</label>
              <input type="number" v-model="simulatorMonthlyContribution" min="0" step="100000">
            </div>
            <div class="simulator-input">
              <label>Rentabilidad esperada anual (%):</label>
              <input type="number" v-model="simulatorExpectedReturn" step="0.1">
            </div>
            <div class="simulator-input">
              <label>Período (años):</label>
              <input type="number" v-model="simulatorYears" min="1" max="30">
            </div>
            <button @click="runSimulation">Simular</button>
          </div>
          <div class="simulator-chart">
            <canvas ref="simulatorChart"></canvas>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="no-data">
      <p>No se encontraron datos de inversión</p>
    </div>
  </div>
</template>

<script setup>
import { ref, nextTick, onUnmounted, computed } from 'vue';
import { initializeApp } from 'firebase/app';
import { getFirestore, doc, onSnapshot } from 'firebase/firestore';
import Chart from 'chart.js/auto';
import { firebaseConfig } from '@/config';
import 'chartjs-adapter-date-fns';
import { getUf, getUsd, getIpc} from '@/services/apiBancoCentral';
import '@/components/InvestmentDashboards.css';

const firebaseApp = initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp);

// Refs para datos y configuración
const document = ref(null);
const error = ref(null);
const loading = ref(true);
const portfolioChart = ref(null);
const returnsChart = ref(null);
const simulatorChart = ref(null);

// Configuración de visualización
const viewPeriod = ref('daily');
const dateRange = ref('all');
const benchmark = ref('none');
const benchmarkData = ref(null);

// Configuración del simulador
const simulatorMonthlyContribution = ref(0);
const simulatorExpectedReturn = ref(8);
const simulatorYears = ref(5);

// Instancias de gráficos
let portfolioChartInstance = null;
let returnsChartInstance = null;
let simulatorChartInstance = null;

// Procesamiento de datos
const rawData = computed(() => {
  if (!document.value?.array) return null;
  return document.value.array.map(item => ({
    date: new Date(item.date.seconds * 1000),
    portfolioValue: item.portfolioValue,
    dailyReturn: item.dailyReturn * 100,
    contributions: item.contributions,
    portfolioIndex: item.portfolioIndex
  })).sort((a, b) => a.date - b.date);
});

// Filtrado por rango de fechas
const filteredData = computed(() => {
  if (!rawData.value) return [];
  
  // Usar el último registro del portafolio como fecha actual
  const now = rawData.value.at(-1)?.date || new Date();
  let cutoffDate = new Date(0); // Por defecto, todo el período
  
  switch(dateRange.value) {
    case '7d': cutoffDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000); break;
    case '30d': cutoffDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000); break;
    case '3m': cutoffDate = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate()); break;
    case '1y': cutoffDate = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()); break;
  }
  
  return rawData.value.filter(item => dateRange.value === 'all' || item.date >= cutoffDate);
});

// Agrupación por periodo (diario/mensual)
const periodData = computed(() => {
  if (!filteredData.value.length) return [];
  
  if (viewPeriod.value === 'daily') {
    return filteredData.value.map(item => ({
      date: item.date,
      value: item.portfolioValue,
      return: item.dailyReturn,
      contribution: item.contributions
    }));
  }
  
  // Agrupación mensual
  const groups = {};
  
  filteredData.value.forEach(item => {
    const key = `${item.date.getFullYear()}-${item.date.getMonth()}`;
    if (!groups[key]) {
      groups[key] = {
        dates: [],
        values: [],
        returns: [],
        contributions: []
      };
    }
    groups[key].dates.push(item.date);
    groups[key].values.push(item.portfolioValue);
    groups[key].returns.push(item.dailyReturn);
    groups[key].contributions.push(item.contributions);
  });
  
  return Object.keys(groups).map(key => {
    const group = groups[key];
    const lastDate = new Date(Math.max(...group.dates.map(d => d.getTime())));
    
    // Calcula la rentabilidad mensual
    const firstValue = group.values[0];
    const lastValue = group.values.at(-1);
    const contributionsDuringMonth = group.contributions.reduce((sum, c) => sum + c, 0);

    return {
      date: lastDate,
      value: lastValue,
      return: ((lastValue - firstValue) / firstValue) * 100, // Rentabilidad simple
      contribution: contributionsDuringMonth
    };
  });
});

// Métricas calculadas
const lastPortfolioValue = computed(() => periodData.value.at(-1)?.value || 0);

const totalContributions = computed(() => {
  if (!rawData.value) return 0;
  return rawData.value[rawData.value.length-1].contributions;
});

const calculatePortafolioReturn = () => {
  if (!rawData.value?.length || rawData.value.length < 2) return 0;

  let cumulativePortafolioIndex = 1

  for (let i = 1; i < rawData.value.length; i++) {
    const currentIncrease = (1 + rawData.value[i].dailyReturn/100)
    cumulativePortafolioIndex = cumulativePortafolioIndex* currentIncrease
  }

  return Math.round((cumulativePortafolioIndex-1)*100); 
};

const truePortafolioPercentage = computed(calculatePortafolioReturn);

const calculateTrueReturn = () => {
  const portafolioIndex = lastPortfolioValue.value/totalContributions.value

  return Math.round((portafolioIndex-1) * 100);
};

const trueReturnPercentage = computed(calculateTrueReturn);


const maxDrawdown = computed(() => {
  if (!periodData.value.length) return 0;
  let peak = periodData.value[0].value;
  let maxDd = 0;
  for (const item of periodData.value) {
    if (item.value > peak) peak = item.value;
    const dd = (item.value - peak) / peak;
    if (dd < maxDd) maxDd = dd;
  }
  return maxDd * 100;
});

const volatility = computed(() => {
  if (!periodData.value.length) return 0;
  const returns = periodData.value.map(i => i.return);
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / returns.length;
  return Math.sqrt(variance);
});

const annualVolatility = computed(() => volatility.value * Math.sqrt(viewPeriod.value === 'daily' ? 252 : 12));

// Cálculo de CAGR (Tasa de Crecimiento Anual Compuesta) mejorado para múltiples aportes
const annualizedReturn = computed(() => {
  function diferenciaEnDias(fecha1, fecha2) {
    // Convertir ambas fechas a milisegundos
    const fecha1Ms = fecha1.getTime();
    const fecha2Ms = fecha2.getTime();
    
    // Calcular la diferencia en milisegundos
    const diferenciaMs = Math.abs(fecha2Ms - fecha1Ms);
    
    // Convertir milisegundos a días (1000 ms * 60 s * 60 min * 24 h)
    const dias = Math.floor(diferenciaMs / (1000 * 60 * 60 * 24));
    
    return dias;
  }
  const data = rawData.value;
  const lastValue = lastPortfolioValue.value;

  if (!data?.length || !lastValue) return 0;

  const firstEntry = data[0];
  const lastEntry = data.at(-1);

  // Asegurarse de que las fechas sean instancias de Date
  const firstDate = firstEntry.date;
  const lastDate = lastEntry.date;

  const totalDays = diferenciaEnDias(lastDate, firstDate);
  if (totalDays <= 0) return 0;


  const Vi = 0;
  const Vf = lastValue;

  let weightedContributions = 0;
  let totalContributions = 0;

  for (let i = 0; i < data.length; i++){
    const entry = data[i]
    let contributions
    if (i > 0){
      contributions = entry.contributions - data[i-1].contributions
    } else {
      contributions = entry.contributions
    }
    
    if (contributions > 0) {
      const entryDate = entry.date;
      const daysInvested = diferenciaEnDias(lastDate, entryDate);

      const weight = daysInvested / totalDays;

      weightedContributions += contributions * weight;
      totalContributions += contributions;
    }
  }

  const numerator = Vf - Vi - totalContributions;
  const denominator = Vi + weightedContributions;


  if (denominator <= 0) return 0;

  const returnRatio = numerator / denominator;
  const annualized = ((1 + returnRatio) ** (365 / totalDays)) - 1;

  return Math.round((annualized * 100));
});



const sharpeRatio = computed(() => {
  if (!periodData.value.length || !annualVolatility.value) return 0;
  const riskFreeRate = 0.05; // Tasa libre de riesgo (ej: 5%)
  return (annualizedReturn.value - riskFreeRate) / annualVolatility.value;
});

// Formateadores
const formatCurrency = (value) => new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
}).format(value);

const formatPercentage = (value) => {
  if (typeof value !== 'number' || isNaN(value)) return '0.00%';
  const sign = value >= 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
};

const formatDate = (date) => new Intl.DateTimeFormat('es-CL', {
  year: 'numeric',
  month: 'short',
  day: 'numeric'
}).format(date);

const formatMonth = (date) => new Intl.DateTimeFormat('es-CL', {
  year: 'numeric',
  month: 'long'
}).format(date);

// Funciones para crear gráficos
const createCharts = () => {
  if (!periodData.value.length) return;
  
  destroyCharts();
  createMainCharts();
  createSimulatorChart();
};

const createMainCharts = () => {
  const portfolioCtx = portfolioChart.value.getContext('2d');
  const portfolioLabels = periodData.value.map(item => viewPeriod.value === 'daily' ? formatDate(item.date) : formatMonth(item.date));
  
  const portfolioDatasets = [{
    label: 'Valor del Portafolio',
    data: periodData.value.map(item => item.value),
    borderColor: '#4e73df',
    backgroundColor: 'rgba(78, 115, 223, 0.05)',
    borderWidth: 2,
    pointRadius: 2,
    fill: true,
    tension: 0.3
  }];

  // Agregar la serie de aportes reajustados si el benchmark está seleccionado
  if (benchmark.value !== 'none' && benchmarkData.value) {
    portfolioDatasets.push({
      label: `Aportes Reajustados por ${benchmark.value.toUpperCase()}`,
      data: benchmarkData.value.values,
      borderColor: '#ff6384',
      backgroundColor: 'rgba(255, 99, 132, 0.1)',
      borderWidth: 2,
      pointRadius: 1,
      fill: false,
      tension: 0.3
    });
  }
  
  portfolioChartInstance = new Chart(portfolioCtx, {
    type: 'line',
    data: {
      labels: portfolioLabels,
      datasets: portfolioDatasets
    },
    options: {
      responsive: true,
      plugins: {
        tooltip: {
          callbacks: {
            label: (context) => `Valor: ${formatCurrency(context.raw)}`
          }
        }
      },
      scales: {
        y: {
          ticks: {
            callback: (value) => formatCurrency(value)
          }
        }
      }
    }
  });

  const returnsCtx = returnsChart.value.getContext('2d');
  
  returnsChartInstance = new Chart(returnsCtx, {
    type: 'bar',
    data: {
      labels: portfolioLabels,
      datasets: [{
        label: `Rentabilidad ${viewPeriod.value === 'daily' ? 'Diaria' : 'Mensual'} (%)`,
        data: periodData.value.map(item => item.return),
        backgroundColor: periodData.value.map(item => 
          item.return >= 0 ? 'rgba(40, 167, 69, 0.7)' : 'rgba(220, 53, 69, 0.7)'),
        borderColor: periodData.value.map(item => 
          item.return >= 0 ? 'rgba(40, 167, 69, 1)' : 'rgba(220, 53, 69, 1)'),
        borderWidth: 1
      }]
    },
    options: {
      responsive: true,
      plugins: {
        tooltip: {
          callbacks: {
            label: (context) => `Rentabilidad: ${context.raw.toFixed(2)}%`
          }
        }
      }
    }
  });
};

const createSimulatorChart = () => {
  runSimulation();
};

const runSimulation = () => {
  if (!periodData.value.length) return;
  
  const monthlyRate = Math.pow(1 + simulatorExpectedReturn.value / 100, 1/12) - 1;
  const months = simulatorYears.value * 12;
  const currentValue = lastPortfolioValue.value;
  const projection = [];
  
  for (let i = 0; i <= months; i++) {
    if (i === 0) {
      projection.push(currentValue);
    } else {
      const previousValue = projection[i-1];
      const newValue = previousValue * (1 + monthlyRate) + simulatorMonthlyContribution.value;
      projection.push(newValue);
    }
  }
  
  const labels = Array.from({length: months + 1}, (_, i) => {
    const date = new Date();
    date.setMonth(date.getMonth() + i);
    return formatMonth(date);
  });
  
  
  const ctx = simulatorChart.value.getContext('2d');
  if (simulatorChartInstance){
    simulatorChartInstance.destroy();
  }
  simulatorChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Proyección del Portafolio',
        data: projection,
        borderColor: '#ff6384',
        backgroundColor: 'rgba(255, 99, 132, 0.1)',
        borderWidth: 2,
        fill: true,
        tension: 0.3
      }]
    },
    options: {
      responsive: true,
      plugins: {
        tooltip: {
          callbacks: {
            label: (context) => `Valor: ${formatCurrency(context.raw)}`
          }
        }
      },
      scales: {
        y: {
          ticks: {
            callback: (value) => formatCurrency(value)
          }
        }
      }
    }
  });
};

// Obtener datos de benchmark desde API
const updateBenchmark = async () => {
  if (benchmark.value === 'none') {
    benchmarkData.value = null;
    updateCharts();
    return;
  }

  try {
    if (!filteredData.value.length) return;
    
    const startDate = formatDateForAPI(filteredData.value[0].date);
    const endDate = formatDateForAPI(filteredData.value.at(-1).date);
    
    let benchmarkSeries = [];
    switch(benchmark.value) {
      case 'ipc':
        benchmarkSeries = await getIpc(startDate, endDate);
        break;
      case 'dolar':
        benchmarkSeries = await getUsd(startDate, endDate);
        break;
      case 'uf':
        benchmarkSeries = await getUf(startDate, endDate);
        break;
    }
    
    if (!benchmarkSeries.length) return;

    // Procesamiento de datos del benchmark
    const benchmarkValues = benchmarkSeries.map(item => item.value);
    const benchmarkDates = benchmarkSeries.map(item => new Date(item.date));
    const finalBenchmarkValue = benchmarkValues.at(-1);

    // Calcular factor de ajuste para cada aporte
    let adjustedContributions = 0;
    const reajustedValues = [];

    for (const item of filteredData.value) {
      const contribution = item.contributions;
      
      // Encontrar el valor del benchmark más cercano a la fecha del aporte
      let benchmarkValueAtDate = finalBenchmarkValue;
      for (let i = 0; i < benchmarkDates.length; i++) {
        if (benchmarkDates[i] >= item.date) {
          benchmarkValueAtDate = i > 0 ? benchmarkValues[i-1] : benchmarkValues[0];
          break;
        }
      }
      
      // Calcular factor de ajuste y aplicar al aporte
      const adjustmentFactor = finalBenchmarkValue / benchmarkValueAtDate;
      adjustedContributions += contribution * adjustmentFactor;
      reajustedValues.push(adjustedContributions);
    }

    benchmarkData.value = {
      values: reajustedValues,
      dates: filteredData.value.map(item => item.date)
    };
    
    updateCharts();
  } catch (err) {
    console.error('Error al obtener datos de benchmark:', err);
    benchmarkData.value = null;
  }
};

const formatDateForAPI = (date) => {
  return date.toISOString().split('T')[0];
};

const destroyCharts = () => {
  [portfolioChartInstance, returnsChartInstance, simulatorChartInstance].forEach(chart => {
    if (chart) chart.destroy();
  });
};

const updateCharts = () => {
  nextTick(() => {
    createCharts();
  });
};

// Carga de datos inicial
const docRef = doc(db, 'investmentEvolutions', 'user1');
const unsubscribe = onSnapshot(docRef, (doc) => {
  loading.value = false;
  if (doc.exists()) {
    document.value = { id: doc.id, ...doc.data() };
    nextTick(() => {
      // Se crea el gráfico con los datos iniciales
      createCharts();
      // Y luego se actualiza el benchmark si estaba seleccionado
      updateBenchmark();
    });
  } else {
    error.value = 'Documento no existe';
  }
}, (err) => {
  loading.value = false;
  error.value = err.message;
});

// Limpieza al desmontar
onUnmounted(() => {
  unsubscribe();
  destroyCharts();
});
</script>