import { bancoCentral } from '@/config'

async function fetchIndicator(code, startDate, endDate) {
  const baseUrl = 'https://si3.bcentral.cl/SieteRestWS/SieteRestWS.ashx';
  const { user, pass} = bancoCentral

  const params = new URLSearchParams({
    user,
    pass,
    function: 'GetSeries',
    timeseries: code,
    firstdate: startDate,
    lastdate: endDate,
  });

  const originalUrl = `${baseUrl}?${params.toString()}`;

  // 🔧 Usamos el proxy para evitar el error de CORS
  const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(originalUrl)}`;

  const response = await fetch(proxyUrl, {
      cache: 'force-cache'
    }
  );
  if (!response.ok) throw new Error(`HTTP error ${response.status}`);

  const data = await response.json();

  if (data.Codigo !== 0) throw new Error(`API error: ${data.Descripcion}`);

  return data.Series.Obs.map(obs => ({
    date: obs.indexDateString,
    value: parseFloat(obs.value),
  }));
}

// Códigos indicadores
const codes = {
  uf: "F073.UFF.PRE.Z.D",
  dolar: "F073.TCO.PRE.Z.D",
  ipc: "F074.IPC.VAR.Z.Z.C.M",
};

// Funciones exportables
export async function getUf(startDate, endDate) {
  return fetchIndicator(codes.uf, startDate, endDate);
}

export async function getUsd(startDate, endDate) {
  return fetchIndicator(codes.dolar, startDate, endDate);
}

export async function getIpc(startDate, endDate) {
  return fetchIndicator(codes.ipc, startDate, endDate);
}
