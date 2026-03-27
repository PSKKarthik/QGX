const Query = require('../models/Query');
const logger = require('../config/logger');
const Answer = require('../models/Answer');
const SubComment = require('../models/SubComment');
const User = require('../models/User');
const Course = require('../models/Course');
const mongoose = require('mongoose');
const { checkBadges } = require('./badgeController');

// ===================== HELPERS =====================

async function awardXP(userId, amount) {
  if (!userId || !amount) return;
  if (!mongoose.Types.ObjectId.isValid(userId)) return;
  await User.findByIdAndUpdate(userId, { $inc: { xp: amount } });
}

function calcTrendingScore(query) {
  const likes = query.likes ? query.likes.length : 0;
  const answers = query.answers ? query.answers.length : 0;
  const views = query.views || 0;
  const msSince = Date.now() - new Date(query.createdAt).getTime();
  const hoursSince = msSince / (1000 * 60 * 60);
  let recency = 0;
  if (hoursSince < 1) recency = 50;
  else if (hoursSince < 6) recency = 30;
  else if (hoursSince < 24) recency = 10;
  return (likes * 3) + (answers * 2) + (views * 1) + recency;
}

// ===================== POST QUERY =====================
exports.postQuery = async (req, res) => {
  try {
    const { title, description, tags, linkedTo, course, isAnonymous, isPublicForum, forumCategory } = req.body;
    if (!title || !description) return res.status(400).json({ message: 'Title and description are required.' });

    const query = await Query.create({
      title: title.trim(),
      description: description.trim(),
      tags: tags ? (Array.isArray(tags) ? tags : String(tags).split(',').map(t => t.trim()).filter(Boolean)) : [],
      linkedTo: linkedTo || { type: 'general' },
      course: course || null,
      isAnonymous: !!isAnonymous,
      isPublicForum: !!isPublicForum,
      forumCategory: forumCategory || null,
      ...(mongoose.Types.ObjectId.isValid(req.user.id) && { askedBy: req.user.id }),
    });

    await awardXP(req.user.id, 10);
    await checkBadges(req.user.id);

    const populated = await query.populate('askedBy', 'fullName qgxId role');
    res.status(201).json({ query: populated });
  } catch (err) {
    logger.error('postQuery error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET PUBLIC FORUMS =====================
exports.getPublicForums = async (req, res) => {
  try {
    const { category, filter, search, page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const q = { isPublicForum: true, isDeleted: false };
    if (category && category !== 'all') q.forumCategory = { $regex: new RegExp(category, 'i') };
    if (filter === 'solved') q.bestAnswer = { $ne: null };
    if (filter === 'unsolved') q.bestAnswer = null;
    if (search) {
      q.$or = [
        { title: { $regex: search, $options: 'i' } },
        { tags: { $in: [new RegExp(search, 'i')] } },
      ];
    }

    let sort = {};
    if (!filter || filter === 'trending') sort = { isFeatured: -1, trendingScore: -1, createdAt: -1 };
    else sort = { isFeatured: -1, createdAt: -1 };

    const [queries, total] = await Promise.all([
      Query.find(q)
        .sort(sort)
        .skip(skip)
        .limit(parseInt(limit))
        .populate('askedBy', 'fullName qgxId role')
        .lean(),
      Query.countDocuments(q),
    ]);

    res.json({ queries, total, page: parseInt(page), totalPages: Math.ceil(total / parseInt(limit)) });
  } catch (err) {
    logger.error('getPublicForums error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET QUERIES (PRIVATE FEED) =====================
exports.getQueries = async (req, res) => {
  try {
    const { filter, courseId, search, page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const userId = req.user.id;
    const role = req.user.role;

    let q = { isDeleted: false };

    if (role === 'student') {
      const Enrollment = require('../models/Enrollment');
      const enrollments = await Enrollment.find({ student: userId }).select('course');
      const courseIds = enrollments.map(e => e.course);
      q.$or = [{ course: { $in: courseIds } }, { askedBy: userId }];
    } else if (role === 'teacher') {
      const courses = await Course.find({ teacher: userId }).select('_id');
      const courseIds = courses.map(c => c._id);
      q.course = { $in: courseIds };
    }

    if (courseId) { delete q.$or; q.course = courseId; }
    if (filter === 'mine') { delete q.$or; delete q.course; q.askedBy = userId; }
    if (filter === 'answered') q.bestAnswer = { $ne: null };
    if (filter === 'unanswered') q.bestAnswer = null;
    if (filter === 'trending') q.isTrending = true;
    if (search) {
      q.$or = [
        { title: { $regex: search, $options: 'i' } },
        { tags: { $in: [new RegExp(search, 'i')] } },
      ];
    }

    const [queries, total] = await Promise.all([
      Query.find(q)
        .sort({ isPinned: -1, trendingScore: -1, createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .populate('askedBy', 'fullName qgxId role')
        .lean(),
      Query.countDocuments(q),
    ]);

    res.json({ queries, total, page: parseInt(page), totalPages: Math.ceil(total / parseInt(limit)) });
  } catch (err) {
    logger.error('getQueries error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET SINGLE QUERY =====================
exports.getQueryById = async (req, res) => {
  try {
    const query = await Query.findOne({ _id: req.params.id, isDeleted: false })
      .populate('askedBy', 'fullName qgxId role')
      .populate('course', 'title')
      .populate({
        path: 'answers',
        match: { isDeleted: false },
        populate: [
          { path: 'answeredBy', select: 'fullName qgxId role' },
          {
            path: 'subComments',
            match: { isDeleted: false },
            populate: { path: 'postedBy', select: 'fullName qgxId role' },
          },
        ],
      });

    if (!query) return res.status(404).json({ message: 'Query not found.' });

    await Query.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } });

    res.json({ query });
  } catch (err) {
    logger.error('getQueryById error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== TOGGLE LIKE — QUERY =====================
exports.toggleLikeQuery = async (req, res) => {
  try {
    const query = await Query.findOne({ _id: req.params.id, isDeleted: false });
    if (!query) return res.status(404).json({ message: 'Query not found.' });

    const userId = req.user.id;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.json({ likes: query.likes.length, dislikes: query.dislikes.length, userLiked: false });
    }
    const alreadyLiked = query.likes.map(String).includes(userId);

    if (alreadyLiked) {
      query.likes.pull(userId);
    } else {
      query.likes.addToSet(userId);
      query.dislikes.pull(userId);
      if (query.likes.length === 5 && !query.xpAwardedToAsker) {
        await awardXP(query.askedBy, 20);
        query.xpAwardedToAsker = true;
      }
      if (query.likes.length === 10 && !query.xpAwardedAt10Likes) {
        await awardXP(query.askedBy, 30);
        query.xpAwardedAt10Likes = true;
      }
    }

    query.trendingScore = calcTrendingScore(query);
    query.isTrending = query.trendingScore >= 100;
    await query.save();

    res.json({ likes: query.likes.length, dislikes: query.dislikes.length, userLiked: !alreadyLiked });
  } catch (err) {
    logger.error('toggleLikeQuery error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== TOGGLE DISLIKE — QUERY =====================
exports.toggleDislikeQuery = async (req, res) => {
  try {
    const query = await Query.findOne({ _id: req.params.id, isDeleted: false });
    if (!query) return res.status(404).json({ message: 'Query not found.' });

    const userId = req.user.id;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.json({ likes: query.likes.length, dislikes: query.dislikes.length, userDisliked: false });
    }
    const alreadyDisliked = query.dislikes.map(String).includes(userId);

    if (alreadyDisliked) {
      query.dislikes.pull(userId);
    } else {
      query.dislikes.addToSet(userId);
      query.likes.pull(userId);
    }

    query.trendingScore = calcTrendingScore(query);
    query.isTrending = query.trendingScore >= 100;
    await query.save();

    res.json({ likes: query.likes.length, dislikes: query.dislikes.length, userDisliked: !alreadyDisliked });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== TOGGLE HEART — QUERY =====================
exports.toggleHeartQuery = async (req, res) => {
  try {
    const query = await Query.findOne({ _id: req.params.id, isDeleted: false });
    if (!query) return res.status(404).json({ message: 'Query not found.' });

    const userId = req.user.id;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.json({ hearts: (query.hearts || []).length, userHearted: false });
    }
    if (!query.hearts) query.hearts = [];
    const alreadyHearted = query.hearts.map(String).includes(userId);
    if (alreadyHearted) query.hearts.pull(userId);
    else query.hearts.addToSet(userId);
    await query.save();
    res.json({ hearts: query.hearts.length, userHearted: !alreadyHearted });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== PIN QUERY =====================
exports.pinQuery = async (req, res) => {
  try {
    const query = await Query.findOne({ _id: req.params.id, isDeleted: false });
    if (!query) return res.status(404).json({ message: 'Query not found.' });
    query.isPinned = !query.isPinned;
    await query.save();
    res.json({ isPinned: query.isPinned, message: query.isPinned ? 'Pinned!' : 'Unpinned.' });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== MAKE PUBLIC =====================
exports.makePublic = async (req, res) => {
  try {
    const { forumCategory, keepAnonymous } = req.body;
    const query = await Query.findOne({ _id: req.params.id, isDeleted: false });
    if (!query) return res.status(404).json({ message: 'Query not found.' });
    query.isPublicForum = true;
    query.forumCategory = forumCategory || 'General';
    if (keepAnonymous !== undefined) query.isAnonymous = !!keepAnonymous;
    await query.save();
    res.json({ message: 'Posted to public forum!' });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== FEATURE QUERY (ADMIN) =====================
exports.featureQuery = async (req, res) => {
  try {
    const query = await Query.findOne({ _id: req.params.id, isDeleted: false });
    if (!query) return res.status(404).json({ message: 'Query not found.' });
    query.isFeatured = !query.isFeatured;
    if (query.isFeatured) query.isPublicForum = true;
    await query.save();
    res.json({ isFeatured: query.isFeatured, message: query.isFeatured ? 'Featured!' : 'Unfeatured.' });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== REPORT QUERY =====================
exports.reportQuery = async (req, res) => {
  try {
    const query = await Query.findOne({ _id: req.params.id, isDeleted: false });
    if (!query) return res.status(404).json({ message: 'Query not found.' });
    if (!mongoose.Types.ObjectId.isValid(req.user.id)) {
      return res.json({ message: 'Reported. Admins will review this post.' });
    }
    const validReasons = ['Spam', 'Inappropriate', 'Harassment', 'Wrong info', 'Off topic', 'Other'];
    const reason = validReasons.includes(req.body.reason) ? req.body.reason : 'Other';
    // Prevent duplicate reports from same user
    const alreadyReported = query.reportedBy.some(r => String(r.user) === req.user.id);
    if (!alreadyReported) {
      query.reportedBy.push({ user: req.user.id, reason, reportedAt: new Date() });
      await query.save();
    }
    res.json({ message: 'Reported. Admins will review this post.' });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== CLEAR REPORTS (ADMIN/TEACHER) =====================
exports.clearReports = async (req, res) => {
  try {
    const query = await Query.findOne({ _id: req.params.id, isDeleted: false });
    if (!query) return res.status(404).json({ message: 'Query not found.' });
    query.reportedBy = [];
    await query.save();
    res.json({ message: 'Reports cleared.', reportCount: 0 });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== DELETE QUERY =====================
exports.deleteQuery = async (req, res) => {
  try {
    const query = await Query.findOne({ _id: req.params.id, isDeleted: false });
    if (!query) return res.status(404).json({ message: 'Query not found.' });

    const isOwner = String(query.askedBy) === req.user.id;
    const isPrivileged = ['teacher', 'admin'].includes(req.user.role);
    if (!isOwner && !isPrivileged) return res.status(403).json({ message: 'Not allowed.' });

    // Non-privileged owners cannot delete if answers exist (protects answerers' XP)
    if (isOwner && !isPrivileged && query.answers.length > 0) {
      return res.status(400).json({ message: 'Cannot delete a question that already has answers.' });
    }

    query.isDeleted = true;
    await query.save();
    res.json({ message: 'Query deleted.' });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== EDIT QUERY =====================
exports.editQuery = async (req, res) => {
  try {
    const { title, description, tags, forumCategory } = req.body;
    const query = await Query.findOne({ _id: req.params.id, isDeleted: false });
    if (!query) return res.status(404).json({ message: 'Query not found.' });

    const isOwner = String(query.askedBy) === req.user.id;
    const isPrivileged = ['teacher', 'admin'].includes(req.user.role);
    if (!isOwner && !isPrivileged) return res.status(403).json({ message: 'Not allowed.' });

    if (title) query.title = title.trim();
    if (description) query.description = description.trim();
    if (tags !== undefined) {
      query.tags = Array.isArray(tags) ? tags : String(tags).split(',').map(t => t.trim()).filter(Boolean);
    }
    if (forumCategory !== undefined) query.forumCategory = forumCategory;
    query.isEdited = true;
    query.editedAt = new Date();
    await query.save();

    const populated = await Query.findById(query._id).populate('askedBy', 'fullName qgxId role');
    res.json({ query: populated });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== POST ANSWER =====================
exports.postAnswer = async (req, res) => {
  try {
    const { content } = req.body;
    if (!content || !content.trim()) return res.status(400).json({ message: 'Answer content required.' });

    const query = await Query.findOne({ _id: req.params.id, isDeleted: false });
    if (!query) return res.status(404).json({ message: 'Query not found.' });

    const answer = await Answer.create({
      query: query._id,
      ...(mongoose.Types.ObjectId.isValid(req.user.id) && { answeredBy: req.user.id }),
      userRole: req.user.role,
      content: content.trim(),
    });

    query.answers.push(answer._id);
    query.trendingScore = calcTrendingScore(query);
    query.isTrending = query.trendingScore >= 100;
    await query.save();

    await awardXP(req.user.id, 15);
    await checkBadges(req.user.id);

    const populated = await answer.populate('answeredBy', 'fullName qgxId role');
    res.status(201).json({ answer: populated });
  } catch (err) {
    logger.error('postAnswer error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== TOGGLE LIKE — ANSWER =====================
exports.toggleLikeAnswer = async (req, res) => {
  try {
    const answer = await Answer.findOne({ _id: req.params.id, isDeleted: false });
    if (!answer) return res.status(404).json({ message: 'Answer not found.' });

    const userId = req.user.id;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.json({ likes: answer.likes.length, dislikes: answer.dislikes.length });
    }
    const alreadyLiked = answer.likes.map(String).includes(userId);

    if (alreadyLiked) {
      answer.likes.pull(userId);
    } else {
      answer.likes.addToSet(userId);
      answer.dislikes.pull(userId);
      if (answer.likes.length === 5 && !answer.xpAwarded) {
        await awardXP(answer.answeredBy, 25);
        answer.xpAwarded = true;
      }
    }
    await answer.save();
    res.json({ likes: answer.likes.length, dislikes: answer.dislikes.length, userLiked: !alreadyLiked, userDisliked: false });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== TOGGLE DISLIKE — ANSWER =====================
exports.toggleDislikeAnswer = async (req, res) => {
  try {
    const answer = await Answer.findOne({ _id: req.params.id, isDeleted: false });
    if (!answer) return res.status(404).json({ message: 'Answer not found.' });

    const userId = req.user.id;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.json({ likes: answer.likes.length, dislikes: answer.dislikes.length, userLiked: false, userDisliked: false });
    }
    const alreadyDisliked = answer.dislikes.map(String).includes(userId);
    if (alreadyDisliked) answer.dislikes.pull(userId);
    else { answer.dislikes.addToSet(userId); answer.likes.pull(userId); }
    await answer.save();
    res.json({ likes: answer.likes.length, dislikes: answer.dislikes.length, userLiked: false, userDisliked: !alreadyDisliked });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== TOGGLE HEART — ANSWER =====================
exports.toggleHeartAnswer = async (req, res) => {
  try {
    const answer = await Answer.findOne({ _id: req.params.id, isDeleted: false });
    if (!answer) return res.status(404).json({ message: 'Answer not found.' });

    const userId = req.user.id;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.json({ hearts: (answer.hearts || []).length, userHearted: false });
    }
    if (!answer.hearts) answer.hearts = [];
    const alreadyHearted = answer.hearts.map(String).includes(userId);
    if (alreadyHearted) answer.hearts.pull(userId);
    else answer.hearts.addToSet(userId);
    await answer.save();
    res.json({ hearts: answer.hearts.length, userHearted: !alreadyHearted });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== MARK BEST ANSWER =====================
exports.markBestAnswer = async (req, res) => {
  try {
    const answer = await Answer.findOne({ _id: req.params.id, isDeleted: false });
    if (!answer) return res.status(404).json({ message: 'Answer not found.' });

    const query = await Query.findOne({ _id: answer.query, isDeleted: false });
    if (!query) return res.status(404).json({ message: 'Query not found.' });

    const isQueryOwner = String(query.askedBy) === req.user.id;
    const isPrivileged = ['teacher', 'admin'].includes(req.user.role);
    if (!isQueryOwner && !isPrivileged) return res.status(403).json({ message: 'Not allowed.' });

    if (query.bestAnswer) {
      await Answer.findByIdAndUpdate(query.bestAnswer, { isBestAnswer: false });
    }

    answer.isBestAnswer = true;
    await answer.save();
    query.bestAnswer = answer._id;
    await query.save();

    const bonusXP = answer.userRole === 'teacher' ? 150 : 100;
    await awardXP(answer.answeredBy, bonusXP);
    await checkBadges(answer.answeredBy);

    res.json({ message: 'Best answer marked! +' + bonusXP + ' XP awarded.' });
  } catch (err) {
    logger.error('markBestAnswer error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== DELETE ANSWER =====================
exports.deleteAnswer = async (req, res) => {
  try {
    const answer = await Answer.findOne({ _id: req.params.id, isDeleted: false });
    if (!answer) return res.status(404).json({ message: 'Answer not found.' });

    const isOwner = String(answer.answeredBy) === req.user.id;
    const isPrivileged = ['teacher', 'admin'].includes(req.user.role);
    if (!isOwner && !isPrivileged) return res.status(403).json({ message: 'Not allowed.' });

    answer.isDeleted = true;
    await answer.save();
    await Query.findByIdAndUpdate(answer.query, { $pull: { answers: answer._id } });
    res.json({ message: 'Answer deleted.' });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== EDIT ANSWER =====================
exports.editAnswer = async (req, res) => {
  try {
    const { content } = req.body;
    if (!content || !content.trim()) return res.status(400).json({ message: 'Content required.' });

    const answer = await Answer.findOne({ _id: req.params.id, isDeleted: false });
    if (!answer) return res.status(404).json({ message: 'Answer not found.' });

    const isOwner = String(answer.answeredBy) === req.user.id;
    const isPrivileged = ['teacher', 'admin'].includes(req.user.role);
    if (!isOwner && !isPrivileged) return res.status(403).json({ message: 'Not allowed.' });

    answer.content = content.trim();
    answer.isEdited = true;
    answer.editedAt = new Date();
    await answer.save();

    const populated = await answer.populate('answeredBy', 'fullName qgxId role');
    res.json({ answer: populated });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== TOGGLE BOOKMARK =====================
exports.toggleBookmark = async (req, res) => {
  try {
    const query = await Query.findOne({ _id: req.params.id, isDeleted: false });
    if (!query) return res.status(404).json({ message: 'Query not found.' });

    const userId = req.user.id;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.json({ bookmarked: false, bookmarkCount: (query.bookmarkedBy || []).length });
    }
    if (!query.bookmarkedBy) query.bookmarkedBy = [];
    const alreadyBookmarked = query.bookmarkedBy.map(String).includes(userId);
    if (alreadyBookmarked) query.bookmarkedBy.pull(userId);
    else {
      if (query.bookmarkedBy.length >= 500) {
        // Reasonable cap per post
      }
      query.bookmarkedBy.addToSet(userId);
    }
    await query.save();
    res.json({ bookmarked: !alreadyBookmarked, bookmarkCount: query.bookmarkedBy.length });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== GET USER BOOKMARKS =====================
exports.getUserBookmarks = async (req, res) => {
  try {
    const userId = req.user.id;
    if (!mongoose.Types.ObjectId.isValid(userId)) return res.json({ queries: [] });
    const { page = 1, limit = 15 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const [queries, total] = await Promise.all([
      Query.find({ bookmarkedBy: userId, isDeleted: false })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .populate('askedBy', 'fullName qgxId role')
        .lean(),
      Query.countDocuments({ bookmarkedBy: userId, isDeleted: false }),
    ]);
    res.json({ queries, total, page: parseInt(page), totalPages: Math.ceil(total / parseInt(limit)) });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== POST SUB-COMMENT =====================
exports.postSubComment = async (req, res) => {
  try {
    const { content, parentSubCommentId } = req.body;
    if (!content || !content.trim()) return res.status(400).json({ message: 'Comment content required.' });

    const answer = await Answer.findOne({ _id: req.params.id, isDeleted: false });
    if (!answer) return res.status(404).json({ message: 'Answer not found.' });

    const sub = await SubComment.create({
      answer: answer._id,
      ...(mongoose.Types.ObjectId.isValid(req.user.id) && { postedBy: req.user.id }),
      content: content.trim(),
      parentSubComment: parentSubCommentId || null,
    });

    answer.subComments.push(sub._id);
    await answer.save();

    const populated = await sub.populate('postedBy', 'fullName qgxId role');
    res.status(201).json({ subComment: populated });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== VOTE SUB-COMMENT =====================
exports.toggleLikeSubComment = async (req, res) => {
  try {
    const sub = await SubComment.findOne({ _id: req.params.id, isDeleted: false });
    if (!sub) return res.status(404).json({ message: 'Comment not found.' });
    const userId = req.user.id;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.json({ likes: sub.likes.length, dislikes: sub.dislikes.length });
    }
    if (sub.likes.map(String).includes(userId)) sub.likes.pull(userId);
    else { sub.likes.addToSet(userId); sub.dislikes.pull(userId); }
    await sub.save();
    res.json({ likes: sub.likes.length, dislikes: sub.dislikes.length });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

exports.toggleDislikeSubComment = async (req, res) => {
  try {
    const sub = await SubComment.findOne({ _id: req.params.id, isDeleted: false });
    if (!sub) return res.status(404).json({ message: 'Comment not found.' });
    const userId = req.user.id;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.json({ likes: sub.likes.length, dislikes: sub.dislikes.length });
    }
    if (sub.dislikes.map(String).includes(userId)) sub.dislikes.pull(userId);
    else { sub.dislikes.addToSet(userId); sub.likes.pull(userId); }
    await sub.save();
    res.json({ likes: sub.likes.length, dislikes: sub.dislikes.length });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== DELETE SUB-COMMENT =====================
exports.deleteSubComment = async (req, res) => {
  try {
    const sub = await SubComment.findOne({ _id: req.params.id, isDeleted: false });
    if (!sub) return res.status(404).json({ message: 'Comment not found.' });
    const isOwner = String(sub.postedBy) === req.user.id;
    const isPrivileged = ['teacher', 'admin'].includes(req.user.role);
    if (!isOwner && !isPrivileged) return res.status(403).json({ message: 'Not allowed.' });
    sub.isDeleted = true;
    await sub.save();
    await Answer.findByIdAndUpdate(sub.answer, { $pull: { subComments: sub._id } });
    res.json({ message: 'Comment deleted.' });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== ADMIN: ALL FORUM POSTS =====================
exports.getAdminForumPosts = async (req, res) => {
  try {
    const { page = 1, limit = 20, filter } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const q = { isDeleted: false, isPublicForum: true };
    if (filter === 'reported') q['reportedBy.0'] = { $exists: true };
    if (filter === 'featured') q.isFeatured = true;
    const [queries, total] = await Promise.all([
      Query.find(q)
        .sort({ isFeatured: -1, createdAt: -1 })
        .skip(skip).limit(parseInt(limit))
        .populate('askedBy', 'fullName qgxId'),
      Query.countDocuments(q),
    ]);
    res.json({ queries, total, page: parseInt(page), totalPages: Math.ceil(total / parseInt(limit)) });
  } catch (err) { res.status(500).json({ message: 'Server error.' }); }
};

// ===================== TRENDING CRON JOB =====================
exports.recalculateTrending = async () => {
  try {
    const queries = await Query.find({ isDeleted: false });
    const bulk = queries.map(q => ({
      updateOne: {
        filter: { _id: q._id },
        update: { $set: { trendingScore: calcTrendingScore(q), isTrending: calcTrendingScore(q) >= 100 } },
      },
    }));
    if (bulk.length) await Query.bulkWrite(bulk);
    console.log(`[Trending] Updated ${bulk.length} queries`);
  } catch (err) {
    logger.error('[Trending] Error:', err.message);
  }
};
