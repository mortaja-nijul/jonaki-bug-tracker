import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db';
import { allow, projectOf } from '../middleware';
import { csv, makeReport } from '../services/report';
import { reportPdf } from '../services/report-pdf';

export const reports = Router();
const daysIn = (query: unknown) => z.object({ days: z.coerce.number().int().min(7).max(90).default(30) }).parse(query).days;

reports.get('/projects/:projectId/report', allow('report:see'), async (req, res) => {
  const project = await projectOf(req);
  res.json(await makeReport(pool, project.id, daysIn(req.query)));
});
reports.get('/projects/:projectId/report.pdf', allow('report:see'), async (req, res) => {
  const project = await projectOf(req);
  const file = await reportPdf(project, await makeReport(pool, project.id, daysIn(req.query)));
  res.type('application/pdf').attachment(`${project.key}-report.pdf`).send(Buffer.from(file));
});
reports.get('/projects/:projectId/bugs.csv', allow('report:see'), async (req, res) => {
  const project = await projectOf(req);
  const rows = (await pool.query(
    `SELECT b.number, b.title, b.area, b.severity, b.priority, b.status, b.resolution, l.name AS release_name, r.full_name AS reported_name, a.full_name AS assigned_name, b.reopened, b.created_at, b.done_at
     FROM bugs b JOIN users r ON r.id = b.reported_by LEFT JOIN users a ON a.id = b.assigned_to LEFT JOIN releases l ON l.id = b.release_id WHERE b.project_id = $1 ORDER BY b.number`, [project.id])).rows;
  const file = csv([
    ['Bug', 'Title', 'Area', 'Severity', 'Priority', 'Status', 'Result', 'Release', 'Reported by', 'Developer', 'Times it came back', 'Reported', 'Done'],
    ...rows.map((b) => [`${project.key}-${b.number}`, b.title, b.area, b.severity, b.priority, b.status, b.resolution, b.release_name, b.reported_name, b.assigned_name, b.reopened, b.created_at, b.done_at]),
  ]);
  res.type('text/csv; charset=utf-8').attachment(`${project.key}-bugs.csv`).send(file);
});
