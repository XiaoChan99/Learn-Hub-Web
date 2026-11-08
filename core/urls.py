from django.urls import path
from . import views
from django.conf import settings
from django.conf.urls.static import static

urlpatterns = [
    path('', views.landingPage, name='landingPage'),
    path('login/', views.LoginPage, name='LoginPage'),
    path('signup/', views.RegistrationPage, name='RegistrationPage'),
    path('logout/', views.logout_view, name='logout_view'),
    
    path('sidebar/', views.sidebarMenu, name='sidebarMenu'),
    path('footer/', views.footerMenu, name='footerMenu'),
    path('header/', views.headerMenu, name='headerMenu'),
    
    path('dashboard/', views.DashboardPage, name='DashboardPage'),
    path('courses/', views.CoursesPage, name='CoursesPage'),
    
    path('upload/', views.UploadNotesPage, name='UploadNotesPage'),
    # API Upload Endpoint
    path('api/upload-file/', views.upload_file_api, name='upload_file_api'),
    
    # API Delete Endpoint
    path('api/notes/delete/<int:note_id>/', views.delete_file_api, name='DeleteNoteAPI'),
    
    path('notes/view/<int:note_id>/', views.view_note, name='view_note'),
    
    path('ai-tutor/', views.AiTutorPage, name='AiTutorPage'),
    path('api/generate-ai-insight/', views.generate_ai_insight_api, name='generate_ai_insight_api'),
    
    path('studyNow/', views.StudyNowPage, name='StudyNowPage'),
    path('api/study/start/', views.start_exam_session, name='api_start_exam'),
    path('api/study/submit/', views.submit_exam_session, name='api_submit_exam'),
    path('api/study/history/', views.get_exam_history, name='api_exam_history'),
    
    path('api/study/history/<int:session_id>/', views.get_exam_session_detail, name='get_exam_session_detail'),
    path('api/study/history/<int:session_id>/delete/', views.delete_exam_session, name='delete_exam_session'),
    
    path('AskTheFool/', views.AskMrFoolPage, name='AskMrFoolPage'),
    path('api/ask-mr-fool/', views.ask_mr_fool_api, name='ask_mr_fool_api'),
    
    path('analytics/', views.AnalyticsPage, name='AnalyticsPage'),
    
    path('achievements/', views.achievements_page, name='AchievementsPage'),
    
    path('gamification/overview/', views.gamification_overview_view, name='GamificationOverviewPage'),
    path('gamification/streak/', views.gamification_streak_view, name='GamificationStreakPage'),
    path('gamification/challenges/', views.gamification_challenges_view, name='GamificationChallengesPage'),
    path('gamification/badges/', views.gamification_badges_view, name='GamificationBadgesPage'),

    
    
      path('settings/', views.settings_page, name='SettingsPage'),
    path('settings/profile/', views.profile_settings, name='SettingsProfilePage'),
    path('settings/security/', views.security_settings, name='SettingsSecurityPage'),
    path('settings/notifications/', views.notification_settings, name='SettingsNotificationPage'),
    path('settings/appearance/', views.appearance_settings, name='SettingsAppearancePage'),
    path('settings/language/', views.language_settings, name='SettingsLanguagePage'),
    path('settings/privacy/', views.privacy_settings, name='SettingsPrivacyPage'),
    path('settings/privacy/delete-account/', views.delete_account, name='DeleteAccount'),
    path('settings/rate-us/', views.rate_us_page, name='SettingsRateUsPage'),
    path('settings/rate-us/submit/', views.submit_rating_ajax, name='SubmitRatingAjax'),
    
          
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
