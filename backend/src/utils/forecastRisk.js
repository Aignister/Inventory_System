const { Z95 } = require('../constants/ml');

const normalCdf = (x) => {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
};

const stockoutRisk = (position, insight) => {
  const safety = Number(insight.suggested_safety_stock);
  const demandLt = Number(insight.suggested_reorder_point) - safety;
  const sigma = safety / Z95;
  if (sigma < 1e-9) return position < demandLt ? 1 : 0;
  return 1 - normalCdf((position - demandLt) / sigma);
};

const leadTimeDemand = (insight) => Number(insight.suggested_reorder_point) - Number(insight.suggested_safety_stock);

module.exports = { normalCdf, stockoutRisk, leadTimeDemand };
