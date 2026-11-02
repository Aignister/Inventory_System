const STOCKOUT_ALERT = 0.30;
const OVERSTOCK_ALERT = 0.50;

const ROP_LOW = { factor: 0.80, slack: 1 };
const ROP_HIGH = { factor: 1.75, slack: 2 };

const INSIGHT_MAX_AGE_DAYS = 3;

const Z95 = 1.645; 

module.exports = { STOCKOUT_ALERT, OVERSTOCK_ALERT, ROP_LOW, ROP_HIGH, INSIGHT_MAX_AGE_DAYS, Z95 };
