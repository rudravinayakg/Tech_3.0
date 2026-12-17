import { dataStore } from '../services/dataStore.js';

export async function getAlerts(req, res, next) {
  try {
    const alerts = await dataStore.listAlerts(req.user.id);
    return res.json({ alerts });
  } catch (err) {
    return next(err);
  }
}

export async function acknowledgeAlert(req, res, next) {
  try {
    const alert = await dataStore.acknowledgeAlert({
      alertId: req.params.id,
      userId: req.user.id
    });
    if (!alert) {
      return res.status(404).json({ error: 'Alert not found.' });
    }
    return res.json({ alert });
  } catch (err) {
    return next(err);
  }
}
