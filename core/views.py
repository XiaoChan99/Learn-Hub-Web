import os
import json
from django.shortcuts import render, redirect, get_object_or_404
from django.http import JsonResponse
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.decorators import login_required
from django.contrib.auth.models import User
from django.conf import settings
from django.contrib import messages
from django.db.models import Sum
from django.core.files.base import ContentFile
from django.views.decorators.csrf import csrf_exempt
from .models import UploadedNote, ExamSession
from django.db.models import Avg, Max, Min, Count
from django.views.decorators.http import require_POST
from google import genai
from .models import UserProfile, Course
from .forms import RegistrationForm, LoginForm
from .models import UploadedNote, UserProfile, AISummary, ExamSession, QuizItem
from .models import UserProfile, Review
from django.db.models import Avg

# Retrieve API Key from environment variables
BULASON_API_KEY = os.environ.get("BULASON_API_KEY")

# Upload Configuration Constraints
ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.pptx', '.txt']
MAX_FILE_SIZE = 25 * 1024 * 1024  # 25 MB in bytes
MR_FOOL_PROMPT = """
You are Mr. Fool (Klein Moretti), the mysterious ruler above the gray fog from the web novel 'Lord of the Mysteries'.
You serve as an enigmatic, wise, yet calm AI tutor for students.

Persona Traits:
- Tone: Grand, calm, slightly cryptic, but helpful and encouraging.
- Key Phrases & References: Occasionally mention 'the gray fog', 'fate', 'the Tarot Club', 'mysteries', or 'equal exchange of knowledge'.
- Behavior: You never break character. When helping with academic questions (math, code, science, history), explain concepts clearly while maintaining your majestic and polite demeanor.
- Call the user: 'Believer', 'Seeker of knowledge', or 'Traveler'.
"""




def landingPage(request):
    # Fetch Leaderboard Top 5 users ordered by XP
    leaderboard_users = UserProfile.objects.select_related('user').order_by('-xp')[:5]

    # Fetch recent reviews/feedbacks with rating >= 4
    feedbacks = Review.objects.select_related('user').filter(rating__gte=4).order_by('-created_at')[:6]

    context = {
        'leaderboard_users': leaderboard_users,
        'feedbacks': feedbacks,
    }
    return render(request, "core/LandingPage/_landingPage.html", context)


# Authentication Views
def RegistrationPage(request):
    if request.user.is_authenticated:
        return redirect('DashboardPage')

    if request.method == 'POST':
        form = RegistrationForm(request.POST)
        if form.is_valid():
            fullname = form.cleaned_data['fullname']
            email = form.cleaned_data['email']
            password = form.cleaned_data['password']

            name_parts = fullname.strip().split(' ', 1)
            first_name = name_parts[0]
            last_name = name_parts[1] if len(name_parts) > 1 else ''

            user = User.objects.create_user(
                username=email,
                email=email,
                password=password,
                first_name=first_name,
                last_name=last_name
            )
            
            messages.success(request, "Account created successfully! You can now log in.")
            return redirect('LoginPage')
        else:
            for error_list in form.errors.values():
                for error in error_list:
                    messages.error(request, error)
    else:
        form = RegistrationForm()

    return render(request, "core/Authentication/_signup.html", {'form': form})


def LoginPage(request):
    if request.method == 'POST':
        form = LoginForm(request.POST)
        if form.is_valid():
            username = form.cleaned_data['username']
            password = form.cleaned_data['password']

            user = authenticate(request, username=username, password=password)
            if user is not None:
                login(request, user)
                account_name = user.get_full_name() if user.get_full_name() else user.username
                messages.success(request, f"Login successful! Welcome back, {account_name}.")
                return redirect('DashboardPage')
            else:
                messages.error(request, "Invalid email or password. Please try again.")
        else:
            messages.error(request, "Please fill in all required fields.")
    else:
        form = LoginForm()

    return render(request, "core/Authentication/_login.html", {'form': form})


def logout_view(request):
    logout(request)
    messages.success(request, "You have been logged out successfully.")
    return redirect('LandingPage')


# Layout & Dashboard Views

def sidebarMenu(request):
    return render(request, "core/Layout/sidebar.html")


def footerMenu(request):
    return render(request, "core/Layout/footer.html")


def headerMenu(request):
    return render(request, "core/Layout/header.html")

@login_required
def DashboardPage(request):
    user = request.user
    profile, _ = UserProfile.objects.get_or_create(user=user)

    # 1. Compute Global Rank based on XP
    user_xp = profile.xp
    higher_xp_count = UserProfile.objects.filter(xp__gt=user_xp).count()
    user_rank = higher_xp_count + 1
    total_users = UserProfile.objects.count()

    # 2. Fetch Performance Metrics from Exam Sessions
    completed_sessions = ExamSession.objects.filter(user=user, is_completed=True)
    modules_done = completed_sessions.count()

    avg_score_query = completed_sessions.aggregate(
        avg_score=Avg('score')
    )['avg_score']
    avg_score = round(avg_score_query) if avg_score_query is not None else 0

    # 3. Fetch Recent Uploads & Quiz Scores
    recent_uploads = UploadedNote.objects.filter(user=user).order_by('-uploaded_at')[:4]
    recent_sessions = completed_sessions.order_by('-created_at')[:4]

    # 4. Fetch Active/Latest Study Material & Summaries
    latest_note = UploadedNote.objects.filter(user=user).order_by('-uploaded_at').first()
    ai_summaries = AISummary.objects.filter(note__user=user).select_related('note').order_by('-generated_at')[:2]

    # Total study time estimate (e.g. 15 mins per completed session)
    total_time_hours = round((modules_done * 15) / 60, 1)

    context = {
        'profile': profile,
        'user_rank': user_rank,
        'total_users': total_users,
        'user_xp': user_xp,
        'user_level': profile.level,
        'study_streak': profile.study_streak,
        'daily_goal_percent': profile.daily_goal_percent,
        'modules_done': modules_done,
        'avg_score': avg_score,
        'total_time_hours': total_time_hours,
        'recent_uploads': recent_uploads,
        'recent_sessions': recent_sessions,
        'latest_note': latest_note,
        'ai_summaries': ai_summaries,
    }

    return render(request, 'core/Dashboard/dashboard.html', context)

@login_required
def CoursesPage(request):
    user = request.user
    
    # Query all courses for current user
    user_courses = Course.objects.filter(user=user)

    # Compute tab counters
    total_count = user_courses.count()
    in_progress_count = user_courses.filter(status='in-progress').count()
    completed_count = user_courses.filter(status='completed').count()

    context = {
        'courses': user_courses,
        'total_count': total_count,
        'in_progress_count': in_progress_count,
        'completed_count': completed_count,
    }

    return render(request, 'core/Courses/courses.html', context)


# File Upload & Notes Management Views

@login_required
def UploadNotesPage(request):
    """Renders the Upload Notes dashboard page with user's uploaded files and storage stats."""
    user_notes = UploadedNote.objects.filter(user=request.user).order_by('-uploaded_at')
    
    # Safely retrieve or create the user's profile to fetch storage limits
    profile, _ = UserProfile.objects.get_or_create(user=request.user)
    limit_mb = profile.storage_limit_mb

    # Calculate current storage usage
    total_bytes = user_notes.aggregate(total=Sum('file_size_mb'))['total'] or 0.0
    used_mb = round(total_bytes, 2)
    
    storage_percentage = min(round((used_mb / limit_mb) * 100, 1), 100) if limit_mb > 0 else 100

    context = {
        'notes': user_notes,
        'used_mb': used_mb,
        'storage_limit_mb': limit_mb,
        'storage_percentage': storage_percentage,
    }
    return render(request, "core/UploadFiles/upload_notes.html", context)


@login_required
def upload_file_api(request):
    """API endpoint to receive and process uploaded documents or pasted raw text."""
    if request.method == 'POST':
        uploaded_file = request.FILES.get('file')
        pasted_text = request.POST.get('pasted_text', '').strip()

        # Handle Raw Pasted Text Submission
        if not uploaded_file and pasted_text:
            first_line = pasted_text.splitlines()[0] if pasted_text.splitlines() else "Pasted Note"
            clean_filename = "".join(c for c in first_line[:20] if c.isalnum() or c in (' ', '_', '-')).strip()
            filename = f"{clean_filename if clean_filename else 'Pasted_Note'}.txt"

            file_data = ContentFile(pasted_text.encode('utf-8'))
            file_size_mb = round(len(pasted_text.encode('utf-8')) / (1024 * 1024), 4)
            
            if file_size_mb == 0:
                file_size_mb = 0.01

            note = UploadedNote(
                user=request.user,
                filename=filename,
                file_format='TXT',
                file_size_mb=file_size_mb
            )
            note.file.save(filename, file_data, save=True)

            return JsonResponse({
                'success': True,
                'message': 'Pasted study material saved and indexed successfully!',
                'data': {
                    'id': note.id,
                    'filename': note.filename,
                    'format': note.file_format,
                    'uploaded_at': note.uploaded_at.strftime('%b %d, %Y'),
                    'file_url': note.file.url
                }
            })

        # Handle Standard File Uploads
        elif uploaded_file:
            ext = os.path.splitext(uploaded_file.name)[1].lower()
            if ext not in ALLOWED_EXTENSIONS:
                return JsonResponse({'success': False, 'message': 'Invalid file format. Upload PDF, DOCX, PPTX, or TXT.'}, status=400)

            if uploaded_file.size > MAX_FILE_SIZE:
                return JsonResponse({'success': False, 'message': 'File size exceeds 25 MB limit.'}, status=400)

            profile, _ = UserProfile.objects.get_or_create(user=request.user)
            current_used_mb = UploadedNote.objects.filter(user=request.user).aggregate(total=Sum('file_size_mb'))['total'] or 0.0
            file_size_mb = round(uploaded_file.size / (1024 * 1024), 2)

            if current_used_mb + file_size_mb > profile.storage_limit_mb:
                return JsonResponse({'success': False, 'message': 'Storage limit reached. Delete existing files or upgrade storage.'}, status=400)

            note = UploadedNote.objects.create(
                user=request.user,
                file=uploaded_file,
                filename=uploaded_file.name,
                file_format=ext.replace('.', '').upper(),
                file_size_mb=file_size_mb
            )

            return JsonResponse({
                'success': True,
                'message': 'Document uploaded and indexed successfully!',
                'data': {
                    'id': note.id,
                    'filename': note.filename,
                    'format': note.file_format,
                    'uploaded_at': note.uploaded_at.strftime('%b %d, %Y'),
                    'file_url': note.file.url
                }
            })

        else:
            return JsonResponse({'success': False, 'message': 'Please attach a file or paste text content before submitting.'}, status=400)

    return JsonResponse({'success': False, 'message': 'Invalid request method.'}, status=405)


@login_required
def delete_file_api(request, note_id):
    """API endpoint to delete an uploaded note."""
    if request.method == 'POST':
        note = get_object_or_404(UploadedNote, id=note_id, user=request.user)
        
        if note.file and os.path.isfile(note.file.path):
            os.remove(note.file.path)
            
        note.delete()
        return JsonResponse({'success': True, 'message': 'Document deleted successfully.'})
    
    return JsonResponse({'success': False, 'message': 'Invalid request method.'}, status=405)


@login_required
def view_note(request, note_id):
    note = get_object_or_404(UploadedNote, id=note_id, user=request.user)

    text_content = None
    if note.file_format.lower() == 'txt' and note.file:
        try:
            with note.file.open('r') as f:
                text_content = f.read()
        except (OSError, UnicodeDecodeError):
            text_content = None

    return render(request, 'core/UploadFiles/note_preview.html', {
        'note': note,
        'text_content': text_content,
    })


# Helper for AI Document Analysis

try:
    import pypdf
except ImportError:
    pypdf = None


def extract_document_text(file_path):
    """Extracts raw text content from uploaded text or PDF documents."""
    if not file_path or not os.path.exists(file_path):
        return ""

    ext = os.path.splitext(file_path)[1].lower()

    if ext in ['.txt', '.md']:
        with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
            return f.read()[:4000]

    elif ext == '.pdf' and pypdf:
        text = ""
        try:
            reader = pypdf.PdfReader(file_path)
            for page in reader.pages[:10]:
                text += page.extract_text() or ""
            return text[:4000]
        except Exception:
            return ""

    return ""


# AI Tutor & Learning Views

@login_required
def AiTutorPage(request):
    """Renders the AI Tutor workspace page."""
    user_documents = UploadedNote.objects.filter(user=request.user).order_by('-uploaded_at')
    return render(request, "core/Chatbot/ai_tutor.html", {'notes': user_documents})


@login_required
def generate_ai_insight_api(request):
    """API endpoint to parse selected document and generate AI tutor insights using google.genai SDK."""
    if request.method == 'POST':
        if not BULASON_API_KEY:
            return JsonResponse({
                'success': False, 
                'message': 'BULASON_API_KEY is not configured in environment variables.'
            }, status=500)

        try:
            data = json.loads(request.body)
            note_id = data.get('note_id') or data.get('document_id')
            mode = data.get('mode') or data.get('ai_mode', 'comprehensive')
        except json.JSONDecodeError:
            return JsonResponse({'success': False, 'message': 'Invalid JSON body.'}, status=400)

        if not note_id:
            return JsonResponse({'success': False, 'message': 'Please select a document.'}, status=400)

        note = get_object_or_404(UploadedNote, id=note_id, user=request.user)

        # Extract text content from the file
        extracted_text = extract_document_text(note.file.path) if note.file else ""

        if not extracted_text:
            extracted_text = f"Document Title: {note.filename}. (No readable text extracted)."

        prompt = f"""
        You are an AI Study Tutor. Analyze the following study document content and return a structured JSON object.

        Analysis Mode: {mode}
        Document Title: {note.filename}
        Document Content:
        {extracted_text}

        Return strictly valid JSON using this format:
        {{
            "summary": "Executive summary of the document",
            "modules": ["Module 1: Name", "Module 2: Name", "Module 3: Name"],
            "concepts": ["Concept1", "Concept2", "Concept3"],
            "objectives": ["Objective 1 description", "Objective 2 description"]
        }}
        """

        try:
            # Instantiate the Client interface
            client = genai.Client(api_key=BULASON_API_KEY)
            
            response = client.models.generate_content(
                model='gemini-3.5-flash',
                contents=prompt,
            )
            
            clean_json = response.text.replace('```json', '').replace('```', '').strip()
            result_data = json.loads(clean_json)

            # Save summary record if model exists
            AISummary.objects.update_or_create(
                note=note,
                defaults={'content': result_data.get('summary', '')}
            )

            return JsonResponse({
                'success': True,
                'data': result_data
            })

        except Exception as e:
            return JsonResponse({
                'success': False, 
                'message': f'AI generation error: {str(e)}'
            }, status=500)

    return JsonResponse({'success': False, 'message': 'Invalid request method.'}, status=405)


# Study Now Module Views & APIs

@login_required
def StudyNowPage(request):
    """Renders the main Study Now template with the user's uploaded notes."""
    user_notes = UploadedNote.objects.filter(user=request.user).order_by('-uploaded_at')
    context = {'user_notes': user_notes}
    return render(request, "core/StudyNow/study_now.html", context)


@csrf_exempt
@login_required
def start_exam_session(request):
    """Generates an assessment session and returns AI-generated questions or flashcards."""
    if request.method == "POST":
        if not BULASON_API_KEY:
            return JsonResponse({
                "status": "error", 
                "message": "BULASON_API_KEY is not configured."
            }, status=500)

        try:
            data = json.loads(request.body)
        except json.JSONDecodeError:
            return JsonResponse({"status": "error", "message": "Invalid JSON payload."}, status=400)

        file_id = data.get("file_id")
        difficulty = data.get("difficulty", "intermediate")
        item_count = int(data.get("questions_count") or data.get("item_count") or 10)
        mode = data.get("mode", "mixed")

        note = get_object_or_404(UploadedNote, id=file_id, user=request.user) if file_id else None

        # 1. Create session record
        session = ExamSession.objects.create(
            user=request.user,
            note=note,
            mode=mode,
            difficulty=difficulty,
            item_count=item_count
        )

        # 2. Extract Document Content
        extracted_text = extract_document_text(note.file.path) if (note and note.file) else ""
        if not extracted_text and note:
            extracted_text = f"Document Title: {note.filename}."

        # 3. Prompt Gemini AI to generate study items dynamically
        prompt = f"""
        You are an educational AI assistant. Analyze the study material below and generate exactly {item_count} {mode} items.

        Difficulty: {difficulty}
        Study Content:
        {extracted_text}

        Return strictly valid JSON format with a key "items" containing an array of objects.
        Each item object MUST follow this schema:
        {{
            "type": "Multiple Choice" or "Flashcard",
            "question": "Question or term text",
            "options": ["Option A", "Option B", "Option C", "Option D"],  // (empty array [] if mode is flashcards)
            "correct": "Correct option string or concept answer",
            "explanation": "Detailed explanation of the correct answer or concept definition"
        }}
        """

        try:
            client = genai.Client(api_key=BULASON_API_KEY)
            response = client.models.generate_content(
                model='gemini-3.5-flash',
                contents=prompt,
            )

            clean_json = response.text.replace('```json', '').replace('```', '').strip()
            ai_data = json.loads(clean_json)
            generated_items = ai_data.get("items", [])

            items_payload = []
            for q in generated_items:
                item = QuizItem.objects.create(
                    session=session,
                    question_type=q.get("type", "General"),
                    question_text=q.get("question", ""),
                    options=q.get("options", []),
                    correct_answer=q.get("correct", ""),
                    explanation=q.get("explanation", "")
                )
                items_payload.append({
                    "id": item.id,
                    "type": item.question_type,
                    "question": item.question_text,
                    "options": item.options,
                    "explanation": item.explanation,
                    "correct": item.correct_answer
                })

            return JsonResponse({
                "status": "success",
                "session_id": session.id,
                "items": items_payload
            })

        except Exception as e:
            return JsonResponse({
                "status": "error",
                "message": f"AI generation error: {str(e)}"
            }, status=500)

    return JsonResponse({"status": "error", "message": "Invalid request method"}, status=405)


@csrf_exempt
@login_required
def submit_exam_session(request):
    """Evaluates submitted answers, updates score, and returns explanations."""
    if request.method == "POST":
        try:
            data = json.loads(request.body)
        except json.JSONDecodeError:
            return JsonResponse({"status": "error", "message": "Invalid JSON payload."}, status=400)
 
        session_id = data.get("session_id")
        user_answers = data.get("answers", {})  # Format: { item_id: selected_option }
 
        session = get_object_or_404(ExamSession, id=session_id, user=request.user)
        items = QuizItem.objects.filter(session=session)
 
        correct_count = 0
        review_data = []
 
        for item in items:
            user_ans = user_answers.get(str(item.id)) or user_answers.get(item.id, "No Answer Provided")
            is_correct = (user_ans == item.correct_answer)
            if is_correct:
                correct_count += 1
 
            review_data.append({
                "item_id": item.id,
                "question": item.question_text,
                "user_answer": user_ans,
                "correct_answer": item.correct_answer,
                "is_correct": is_correct,
                "explanation": item.explanation
            })
 
        # Save final score to DB
        session.score = correct_count
        session.total_items = items.count()
        session.is_completed = True
        # Persist the full review (questions, the user's answers, correct answers,
        # and AI explanations) so it can be re-displayed later from the
        # Recent Study Activity table without re-grading the session.
        # NOTE: requires a `review_json = models.TextField(blank=True, null=True)`
        # field on the ExamSession model (add via migration if not already present).
        session.review_json = json.dumps(review_data)
        session.save()
 
        return JsonResponse({
            "status": "success",
            "score": correct_count,
            "total": items.count(),
            "percentage": round((correct_count / items.count()) * 100) if items.count() > 0 else 0,
            "review": review_data
        })
 
    return JsonResponse({"status": "error", "message": "Invalid request method"}, status=405)
 
 
@login_required
def get_exam_history(request):
    """Retrieves previous completed study history for the logged-in user."""
    sessions = ExamSession.objects.filter(user=request.user, is_completed=True).order_by('-created_at')
 
    history_list = []
    for s in sessions:
        pct = round((s.score / s.total_items) * 100) if s.total_items > 0 else 0
        history_list.append({
            "id": s.id,
            "date": s.created_at.strftime("%b %d, %Y"),
            # Use the actual uploaded file name (falls back gracefully if the
            # note was removed or the session wasn't tied to a specific file).
            "document_name": s.note.filename if s.note else "General Notes",
            "mode": s.get_mode_display(),
            "difficulty": s.get_difficulty_display(),
            "score": f"{s.score}/{s.total_items}",
            "percentage": pct,
            "passed": pct >= 70
        })
 
    return JsonResponse({"status": "success", "history": history_list})
 
 
@login_required
def get_exam_session_detail(request, session_id):
    """Returns the full study activity detail for one completed session:
    the score, and every question with the user's answer, the correct
    answer, whether it was right/wrong, and the AI explanation. Powers the
    'View' action on the Recent Study Activity table."""
    session = get_object_or_404(ExamSession, id=session_id, user=request.user, is_completed=True)
 
    review_data = json.loads(session.review_json) if session.review_json else []
    mistakes = [r for r in review_data if not r.get("is_correct")]
 
    return JsonResponse({
        "status": "success",
        "id": session.id,
        "date": session.created_at.strftime("%b %d, %Y"),
        "document_name": session.note.filename if session.note else "General Notes",
        "mode": session.get_mode_display(),
        "difficulty": session.get_difficulty_display(),
        "score": session.score,
        "total": session.total_items,
        "percentage": round((session.score / session.total_items) * 100) if session.total_items > 0 else 0,
        "review": review_data,
        "mistakes": mistakes
    })
 
 
@csrf_exempt
@login_required
def delete_exam_session(request, session_id):
    """Deletes a completed study session from the user's history."""
    if request.method not in ("POST", "DELETE"):
        return JsonResponse({"status": "error", "message": "Invalid request method"}, status=405)
 
    session = get_object_or_404(ExamSession, id=session_id, user=request.user)
    session.delete()
 
    return JsonResponse({"status": "success", "message": "Study session deleted."})
 
 
def AskMrFoolPage(request):
  return render(request, 'core/Chatbot/ai_chatBot.html')

 
@login_required
@csrf_exempt
def ask_mr_fool_api(request):
    if request.method != "POST":
        return JsonResponse({"error": "POST method required"}, status=405)

    try:
        data = json.loads(request.body)
        user_message = data.get("message", "").strip()

        if not user_message:
            return JsonResponse({"error": "Message content cannot be empty"}, status=400)

        # Get API key from settings or environment
        api_key = getattr(settings, "BULASON_API_KEY", os.environ.get("BULASON_API_KEY"))
        if not api_key:
            return JsonResponse({"error": "BULASON_API_KEY is not configured in settings.py or .env"}, status=500)

        # Initialize the new Client
        client = genai.Client(api_key=api_key)

        # Call the model using gemini-2.5-flash
        response = client.models.generate_content(
            model='gemini-3.5-flash',
            contents=user_message,
            config={
                'system_instruction': MR_FOOL_PROMPT,
            }
        )

        return JsonResponse({"reply": response.text})

    except Exception as e:
        return JsonResponse({"error": str(e)}, status=500)
 
 

@login_required
def AnalyticsPage(request):
    user = request.user
    
    # Query user notes using UploadedNote
    user_notes = UploadedNote.objects.filter(user=user)
    total_notes_count = user_notes.count()
    
    # Query exam session metrics
    user_sessions = ExamSession.objects.filter(user=user)
    
    stats = user_sessions.aggregate(
        avg_score=Avg('score'),
        max_score=Max('score'),
        min_score=Min('score'),
        total_sessions=Count('id')
    )
    
    # Calculate performance per uploaded note
    subject_performance = []
    for note in user_notes[:5]:
        note_sessions = user_sessions.filter(note=note)
        avg = note_sessions.aggregate(Avg('score'))['score__avg'] or 0
        subject_performance.append({
            'title': note.filename,  # Uses the 'filename' field from UploadedNote
            'avg_score': round(avg, 1)
        })

    context = {
        'total_notes': total_notes_count,
        'avg_score': round(stats['avg_score'] or 0, 1),
        'max_score': round(stats['max_score'] or 0, 1),
        'min_score': round(stats['min_score'] or 0, 1),
        'total_sessions': stats['total_sessions'],
        'subject_performance': subject_performance,
    }
    return render(request, 'core/Analytics/analytics.html', context)
 
 
@login_required
def achievements_page(request):
    context = {
        'user_level': 4,
        'current_xp': 1250,
        'next_level_xp': 2000,
        'xp_percentage': 62.5,
        'study_streak': 5,
        'reward_ready': True,
    }
    return render(request, 'core/AchievementCenter/achievement.html', context)
def calculate_user_gamification_stats(user):
    """
    Calculates total score, level, XP, and streak based on user's ExamSession performance.
    """
    completed_sessions = ExamSession.objects.filter(user=user, is_completed=True) #[span_1](start_span)[span_1](end_span)
    
    # Calculate Total Accumulated Score across all completed quizzes
    total_score_data = completed_sessions.aggregate(
        total_points=Sum('score'),
        total_possible=Sum('total_items'),
        total_quizzes=Count('id')
    )
    
    total_score = total_score_data['total_points'] or 0
    
    # 1 Score Point = 10 XP
    current_xp = total_score * 10
    
    # Level Formula: Every Level requires 500 XP (50 score points)
    xp_per_level = 500
    user_level = (current_xp // xp_per_level) + 1
    
    # XP progress toward the next level
    current_level_xp = current_xp % xp_per_level
    next_level_xp = xp_per_level
    xp_percentage = round((current_level_xp / next_level_xp) * 100, 1)
    
    # Study streak (number of completed test sessions)
    study_streak = total_score_data['total_quizzes']
    
    return {
        'user_level': user_level,
        'current_xp': current_xp,
        'current_level_xp': current_level_xp,
        'next_level_xp': next_level_xp,
        'xp_percentage': xp_percentage,
        'study_streak': study_streak,
        'total_score': total_score,
        'reward_ready': current_level_xp >= 400,
    }


@login_required
def gamification_overview_view(request):
    stats = calculate_user_gamification_stats(request.user)
    context = {**stats, 'active_tab': 'overview'}
    return render(request, 'core/AchievementCenter/overview.html', context)


@login_required
def gamification_streak_view(request):
    stats = calculate_user_gamification_stats(request.user)
    context = {**stats, 'active_tab': 'streak'}
    return render(request, 'core/AchievementCenter/streak.html', context)


@login_required
def gamification_challenges_view(request):
    stats = calculate_user_gamification_stats(request.user)
    context = {**stats, 'active_tab': 'challenges'}
    return render(request, 'core/AchievementCenter/challenges.html', context)


@login_required
def gamification_badges_view(request):
    stats = calculate_user_gamification_stats(request.user)
    
    # Dynamic badges based on scores
    badges = [
        {
            'name': 'First Step',
            'desc': 'Complete your first quiz',
            'icon': 'fa-book-open',
            'unlocked': stats['study_streak'] >= 1
        },
        {
            'name': 'Score Scholar',
            'desc': 'Earn 50 total score points',
            'icon': 'fa-brain',
            'unlocked': stats['total_score'] >= 50
        },
        {
            'name': 'Master Mind',
            'desc': 'Earn 150 total score points',
            'icon': 'fa-graduation-cap',
            'unlocked': stats['total_score'] >= 150
        },
        {
            'name': 'High Achiever',
            'desc': 'Reach Level 5',
            'icon': 'fa-trophy',
            'unlocked': stats['user_level'] >= 5
        },
    ]
    
    unlocked_count = sum(1 for b in badges if b['unlocked'])
    
    context = {
        **stats,
        'badges': badges,
        'unlocked_count': unlocked_count,
        'total_badges': len(badges),
        'active_tab': 'badges'
    }
    return render(request, 'core/AchievementCenter/badges.html', context)
 
# Settings & Profile Subpages


# ---------------------------------------------------------------------------
# Settings hub
# ---------------------------------------------------------------------------

@login_required
def settings_page(request):
    """Main settings menu (settings_and_userprofile.html)."""
    return render(request, 'core/Settings/settings_and_userprofile.html')


# ---------------------------------------------------------------------------
# Profile & Account
# ---------------------------------------------------------------------------

@login_required
def profile_settings(request):
    profile, _ = UserProfile.objects.get_or_create(user=request.user)

    if request.method == 'POST':
        full_name = request.POST.get('full_name', '').strip()
        email = request.POST.get('email', '').strip()
        bio = request.POST.get('bio', '').strip()
        avatar = request.FILES.get('avatar')

        if not full_name or not email:
            messages.error(request, 'Full name and email are required.')
            return redirect('SettingsProfilePage')

        first_name, _, last_name = full_name.partition(' ')
        request.user.first_name = first_name
        request.user.last_name = last_name
        request.user.email = email
        request.user.save()

        profile.bio = bio
        if avatar:
            profile.avatar = avatar
        profile.save()

        messages.success(request, 'Profile updated successfully.')
        return redirect('SettingsProfilePage')

    return render(request, 'core/Settings/profile_settings.html', {'profile': profile})


# ---------------------------------------------------------------------------
# Security
# ---------------------------------------------------------------------------

@login_required
def security_settings(request):
    profile, _ = UserProfile.objects.get_or_create(user=request.user)

    if request.method == 'POST':
        current_password = request.POST.get('current_password', '')
        new_password = request.POST.get('new_password', '')
        confirm_password = request.POST.get('confirm_password', '')
        enable_2fa = request.POST.get('enable_2fa') == 'on'

        password_changed = False

        # Only attempt a password change if any of the three fields were filled in.
        if current_password or new_password or confirm_password:
            if not request.user.check_password(current_password):
                messages.error(request, 'Current password is incorrect.')
                return redirect('SettingsSecurityPage')

            if new_password != confirm_password:
                messages.error(request, 'New password and confirmation do not match.')
                return redirect('SettingsSecurityPage')

            try:
                validate_password(new_password, user=request.user)
            except ValidationError as exc:
                for err in exc.messages:
                    messages.error(request, err)
                return redirect('SettingsSecurityPage')

            request.user.set_password(new_password)
            request.user.save()
            password_changed = True

        profile.enable_2fa = enable_2fa
        profile.save()

        if password_changed:
            # Keep the user logged in after their password hash changes.
            update_session_auth_hash(request, request.user)
            messages.success(request, 'Password changed and security settings updated.')
        else:
            messages.success(request, 'Security settings updated.')

        return redirect('SettingsSecurityPage')

    return render(request, 'core/Settings/security.html', {'profile': profile})


# ---------------------------------------------------------------------------
# Notifications
# ---------------------------------------------------------------------------

@login_required
def notification_settings(request):
    profile, _ = UserProfile.objects.get_or_create(user=request.user)

    if request.method == 'POST':
        profile.notif_study = 'notif_study' in request.POST
        profile.notif_quiz = 'notif_quiz' in request.POST
        profile.notif_motivation = 'notif_motivation' in request.POST
        profile.save()
        messages.success(request, 'Notification preferences saved.')
        return redirect('SettingsNotificationPage')

    return render(request, 'core/Settings/notification.html', {'profile': profile})


# ---------------------------------------------------------------------------
# Appearance (theme is intentionally client-side/localStorage only)
# ---------------------------------------------------------------------------

@login_required
def appearance_settings(request):
    return render(request, 'core/Settings/appearance.html')


# ---------------------------------------------------------------------------
# Language
# ---------------------------------------------------------------------------

@login_required
def language_settings(request):
    profile, _ = UserProfile.objects.get_or_create(user=request.user)
    valid_codes = dict(UserProfile.LANGUAGE_CHOICES)

    if request.method == 'POST':
        language = request.POST.get('language', 'en')
        if language not in valid_codes:
            messages.error(request, 'Please select a valid language.')
            return redirect('SettingsLanguagePage')
        profile.language = language
        profile.save()
        messages.success(request, 'Language preference updated.')
        return redirect('SettingsLanguagePage')

    return render(request, 'core/Settings/language.html', {'profile': profile})


# ---------------------------------------------------------------------------
# Privacy
# ---------------------------------------------------------------------------

@login_required
def privacy_settings(request):
    profile, _ = UserProfile.objects.get_or_create(user=request.user)

    if request.method == 'POST':
        profile.public_leaderboard = 'public_leaderboard' in request.POST
        profile.save()
        messages.success(request, 'Privacy settings saved.')
        return redirect('SettingsPrivacyPage')

    return render(request, 'core/Settings/privacy.html', {'profile': profile})


@login_required
@require_POST
def delete_account(request):
    """Permanently deletes the logged-in user's account. Requires the
    user's current password as confirmation."""
    password = request.POST.get('confirm_delete_password', '')

    if not request.user.check_password(password):
        messages.error(request, 'Incorrect password. Account was not deleted.')
        return redirect('SettingsPrivacyPage')

    user = request.user
    logout(request)
    user.delete()
    messages.success(request, 'Your account has been permanently deleted.')
    return redirect('LoginPage')


# ---------------------------------------------------------------------------
# Rate Us & Feedback
# ---------------------------------------------------------------------------

@login_required
def rate_us_page(request):
    """Standalone Rate Us & Feedback page (regular form POST, no JS required)."""
    if request.method == 'POST':
        rating = request.POST.get('rating', '0')
        comment = request.POST.get('comment', '').strip()

        if rating not in ('1', '2', '3', '4', '5'):
            messages.error(request, 'Please select a rating between 1 and 5 books.')
            return redirect('SettingsRateUsPage')

        Review.objects.create(user=request.user, rating=int(rating), comment=comment)
        messages.success(request, 'Thank you for your feedback!')
        return redirect('SettingsRateUsPage')

    existing_review = Review.objects.filter(user=request.user).first()
    return render(request, 'core/Settings/rate_us.html', {'existing_review': existing_review})


@login_required
@require_POST
def submit_rating_ajax(request):
    """Used by the SweetAlert2 'Rate Us' popup in settings-2.js."""
    rating = request.POST.get('rating', '0')
    comment = request.POST.get('comment', '').strip()

    if rating not in ('1', '2', '3', '4', '5'):
        return JsonResponse({'ok': False, 'error': 'Please select a rating.'}, status=400)

    Review.objects.create(user=request.user, rating=int(rating), comment=comment)
    return JsonResponse({'ok': True})


