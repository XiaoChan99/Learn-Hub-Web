import os
from django.db import models
from django.conf import settings
from django.contrib.auth.models import User
from django.db.models.signals import post_save
from django.dispatch import receiver


class UserProfile(models.Model):
    """Extends default Django User model for storage limits and user settings."""

    LANGUAGE_CHOICES = [
        ('en', 'English (US)'),
        ('es', 'Español'),
        ('fr', 'Français'),
        ('ph', 'Filipino / Tagalog'),
    ]

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')
    storage_limit_mb = models.FloatField(default=1000.0)  # Default 1 GB limit

    # --- Profile & Account ---
    bio = models.TextField(blank=True, default='')
    avatar = models.ImageField(upload_to='avatars/', blank=True, null=True)

    # --- Security ---
    enable_2fa = models.BooleanField(default=False)

    # --- Notifications ---
    notif_study = models.BooleanField(default=True)
    notif_quiz = models.BooleanField(default=True)
    notif_motivation = models.BooleanField(default=True)

    # --- Language ---
    language = models.CharField(max_length=10, choices=LANGUAGE_CHOICES, default='en')

    # --- Privacy ---
    public_leaderboard = models.BooleanField(default=True)
    
    # --- Gamification & Stats ---
    xp = models.IntegerField(default=0)
    level = models.IntegerField(default=1)
    study_streak = models.IntegerField(default=1)
    daily_goal_percent = models.IntegerField(default=0)

    def calculate_level(self):
        return (self.xp // 300) + 1

    def save(self, *args, **kwargs):
        self.level = self.calculate_level()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"Profile for {self.user.username}"


@receiver(post_save, sender=User)
def create_or_update_user_profile(sender, instance, created, **kwargs):
    """Make sure every User always has a matching UserProfile so
    `user.profile.<field>` never raises RelatedObjectDoesNotExist in
    templates or views."""
    if created:
        UserProfile.objects.get_or_create(user=instance)
    else:
        UserProfile.objects.get_or_create(user=instance)


class Review(models.Model):
    """Stores 'Rate Us' feedback submitted from either the SweetAlert
    modal (settings-2.js) or the standalone Rate Us & Feedback page."""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='reviews')
    rating = models.IntegerField(choices=[(i, i) for i in range(1, 6)])
    comment = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.rating}★ review by {self.user.username}"


class Subject(models.Model):
    """Optional subject classification for notes and study materials."""
    name = models.CharField(max_length=100, unique=True)
    description = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class UploadedNote(models.Model):
    """Stores uploaded document files and metadata for AI processing."""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='uploaded_notes')
    subject = models.ForeignKey(Subject, on_delete=models.SET_NULL, null=True, blank=True, related_name='notes')
    file = models.FileField(upload_to='uploaded_notes/')
    filename = models.CharField(max_length=255)
    file_format = models.CharField(max_length=10)
    file_size_mb = models.FloatField(default=0.0)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.filename} ({self.user.username})"

    def delete(self, *args, **kwargs):
        """Ensure physical file is removed from storage on model deletion."""
        if self.file and os.path.isfile(self.file.path):
            os.remove(self.file.path)
        super().delete(*args, **kwargs)


class AISummary(models.Model):
    """Stores AI-generated summaries derived from uploaded notes."""
    note = models.OneToOneField(UploadedNote, on_delete=models.CASCADE, related_name='summary')
    content = models.TextField()
    generated_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Summary for {self.note.filename}"


class Quiz(models.Model):
    """Stores AI-generated quizzes derived from uploaded notes."""
    note = models.ForeignKey(UploadedNote, on_delete=models.CASCADE, related_name='quizzes')
    title = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Quiz: {self.title}"


class Question(models.Model):
    """Individual questions generated inside a Quiz."""
    quiz = models.ForeignKey(Quiz, on_delete=models.CASCADE, related_name='questions')
    question_text = models.TextField()
    option_a = models.CharField(max_length=255)
    option_b = models.CharField(max_length=255)
    option_c = models.CharField(max_length=255)
    option_d = models.CharField(max_length=255)
    correct_option = models.CharField(
        max_length=1,
        choices=[('A', 'A'), ('B', 'B'), ('C', 'C'), ('D', 'D')]
    )

    def __str__(self):
        return f"{self.quiz.title} - Question #{self.id}"


class StudyNote(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="study_notes")
    title = models.CharField(max_length=255)
    file = models.FileField(upload_to="notes/")
    uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.title


class ExamSession(models.Model):
    MODE_CHOICES = [
        ('mixed', 'Mixed Quiz Mode'),
        ('mcq', 'Multiple Choice Only'),
        ('truefalse', 'True / False Challenge'),
        ('flashcards', 'AI Flashcards'),
    ]

    DIFFICULTY_CHOICES = [
        ('beginner', 'Beginner / Foundational'),
        ('intermediate', 'Intermediate Application'),
        ('advanced', 'Advanced Expert'),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="exam_sessions")
    note = models.ForeignKey(UploadedNote, on_delete=models.SET_NULL, null=True, blank=True)
    mode = models.CharField(max_length=20, choices=MODE_CHOICES, default='mixed')
    difficulty = models.CharField(max_length=20, choices=DIFFICULTY_CHOICES, default='intermediate')
    item_count = models.IntegerField(default=10)
    score = models.IntegerField(null=True, blank=True)
    total_items = models.IntegerField(default=0)
    is_completed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.user.username} - {self.mode} ({self.created_at.strftime('%Y-%m-%d')})"


class QuizItem(models.Model):
    session = models.ForeignKey(ExamSession, on_delete=models.CASCADE, related_name="items")
    question_type = models.CharField(max_length=50)  # e.g. "Multiple Choice", "True / False"
    question_text = models.TextField()
    options = models.JSONField(default=list)  # Stores options as a JSON array e.g. ["A", "B", "C", "D"]
    correct_answer = models.CharField(max_length=255)
    explanation = models.TextField(blank=True, null=True)

    def __str__(self):
        return f"Item for Session {self.session.id}"

class Course(models.Model):
    STATUS_CHOICES = [
        ('in-progress', 'In Progress'),
        ('completed', 'Completed'),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='courses')
    title = models.CharField(max_length=200)
    category = models.CharField(max_length=100)
    description = models.TextField()
    icon_name = models.CharField(max_length=50, default='book-open')  # Lucide icon identifier (e.g., 'network', 'brain', 'binary', 'shield-check')
    completed_modules = models.IntegerField(default=0)
    total_modules = models.IntegerField(default=10)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='in-progress')
    created_at = models.DateTimeField(auto_now_add=True)

    @property
    def progress_percentage(self):
        if self.total_modules > 0:
            return round((self.completed_modules / self.total_modules) * 100)
        return 0

    def __str__(self):
        return f"{self.title} ({self.user.username})"
