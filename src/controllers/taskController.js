const db = require('../config/database');
const logger = require('../utils/logger');

const taskController = {
  // Get all tasks with filters and pagination
  getAllTasks: async (req, res) => {
    try {
      const {
        status,
        priority,
        page = 1,
        limit = 10,
        sort = 'created_at',
        order = 'desc'
      } = req.query;

      const userId = req.user.id;
      const offset = (page - 1) * limit;

      // Build query dynamically
      let query = 'SELECT * FROM tasks WHERE user_id = ?';
      const params = [userId];

      if (status) {
        query += ' AND status = ?';
        params.push(status);
      }

      if (priority) {
        query += ' AND priority = ?';
        params.push(priority);
      }

      // Add sorting
      const allowedSortFields = ['created_at', 'updated_at', 'due_date', 'priority', 'status'];
      const sortField = allowedSortFields.includes(sort) ? sort : 'created_at';
      const sortOrder = order === 'asc' ? 'ASC' : 'DESC';
      query += ` ORDER BY ${sortField} ${sortOrder}`;

      // Add pagination
      query += ' LIMIT ? OFFSET ?';
      params.push(parseInt(limit), offset);

      // Execute query
      const [tasks] = await db.execute(query, params);

      // Get total count
      let countQuery = 'SELECT COUNT(*) as total FROM tasks WHERE user_id = ?';
      const countParams = [userId];

      if (status) {
        countQuery += ' AND status = ?';
        countParams.push(status);
      }

      if (priority) {
        countQuery += ' AND priority = ?';
        countParams.push(priority);
      }

      const [countResult] = await db.execute(countQuery, countParams);
      const total = countResult[0].total;

      res.status(200).json({
        success: true,
        data: tasks,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / limit)
        }
      });
    } catch (error) {
      logger.error('Get tasks error:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching tasks'
      });
    }
  },

  // Get task by ID
  getTaskById: async (req, res) => {
    try {
      const { id } = req.params;
      const userId = req.user.id;

      const [tasks] = await db.execute(
        'SELECT * FROM tasks WHERE id = ? AND user_id = ?',
        [id, userId]
      );

      if (tasks.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Task not found'
        });
      }

      res.status(200).json({
        success: true,
        data: tasks[0]
      });
    } catch (error) {
      logger.error('Get task error:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching task'
      });
    }
  },

  // Create new task
  createTask: async (req, res) => {
    try {
      const { title, description = '', priority = 'medium', due_date = null } = req.body;
      const userId = req.user.id;

      const [result] = await db.execute(
        'INSERT INTO tasks (user_id, title, description, priority, due_date) VALUES (?, ?, ?, ?, ?)',
        [userId, title, description, priority, due_date]
      );

      const [newTask] = await db.execute(
        'SELECT * FROM tasks WHERE id = ?',
        [result.insertId]
      );

      logger.info(`Task created: ${result.insertId} by user ${userId}`);

      res.status(201).json({
        success: true,
        message: 'Task created successfully',
        data: newTask[0]
      });
    } catch (error) {
      logger.error('Create task error:', error);
      res.status(500).json({
        success: false,
        message: 'Error creating task'
      });
    }
  },

  // Update task
  updateTask: async (req, res) => {
    try {
      const { id } = req.params;
      const userId = req.user.id;
      const updates = req.body;

      // Check if task exists and belongs to user
      const [existingTasks] = await db.execute(
        'SELECT * FROM tasks WHERE id = ? AND user_id = ?',
        [id, userId]
      );

      if (existingTasks.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Task not found'
        });
      }

      // Build update query dynamically
      const allowedFields = ['title', 'description', 'status', 'priority', 'due_date'];
      const updateFields = [];
      const values = [];

      Object.keys(updates).forEach(key => {
        if (allowedFields.includes(key)) {
          updateFields.push(`${key} = ?`);
          values.push(updates[key]);
        }
      });

      if (updateFields.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'No valid fields to update'
        });
      }

      updateFields.push('updated_at = NOW()');
      values.push(id, userId);

      await db.execute(
        `UPDATE tasks SET ${updateFields.join(', ')} WHERE id = ? AND user_id = ?`,
        values
      );

      const [updatedTask] = await db.execute(
        'SELECT * FROM tasks WHERE id = ?',
        [id]
      );

      logger.info(`Task updated: ${id} by user ${userId}`);

      res.status(200).json({
        success: true,
        message: 'Task updated successfully',
        data: updatedTask[0]
      });
    } catch (error) {
      logger.error('Update task error:', error);
      res.status(500).json({
        success: false,
        message: 'Error updating task'
      });
    }
  },

  // Delete task
  deleteTask: async (req, res) => {
    try {
      const { id } = req.params;
      const userId = req.user.id;

      const [result] = await db.execute(
        'DELETE FROM tasks WHERE id = ? AND user_id = ?',
        [id, userId]
      );

      if (result.affectedRows === 0) {
        return res.status(404).json({
          success: false,
          message: 'Task not found'
        });
      }

      logger.info(`Task deleted: ${id} by user ${userId}`);

      res.status(200).json({
        success: true,
        message: 'Task deleted successfully'
      });
    } catch (error) {
      logger.error('Delete task error:', error);
      res.status(500).json({
        success: false,
        message: 'Error deleting task'
      });
    }
  },

  // Update task status
  updateTaskStatus: async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;
      const userId = req.user.id;

      if (!['pending', 'in_progress', 'completed'].includes(status)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid status'
        });
      }

      const [result] = await db.execute(
        'UPDATE tasks SET status = ?, updated_at = NOW() WHERE id = ? AND user_id = ?',
        [status, id, userId]
      );

      if (result.affectedRows === 0) {
        return res.status(404).json({
          success: false,
          message: 'Task not found'
        });
      }

      const [updatedTask] = await db.execute(
        'SELECT * FROM tasks WHERE id = ?',
        [id]
      );

      res.status(200).json({
        success: true,
        message: 'Task status updated',
        data: updatedTask[0]
      });
    } catch (error) {
      logger.error('Update status error:', error);
      res.status(500).json({
        success: false,
        message: 'Error updating task status'
      });
    }
  }
};

module.exports = taskController;
