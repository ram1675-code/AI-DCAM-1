AI D CAM — AI-Powered Intelligent Surveillance System

Team Name: KillerWhales
Team ID: COC-028
Domain: IoT, Embedded Systems and Artificial Intelligence

Problem Statement

Traditional CCTV surveillance systems primarily record video footage and rely heavily on continuous human monitoring. This often leads to delayed identification of critical incidents such as overspeeding, restricted-area intrusion, road accidents, theft and physical altercations.

Manual monitoring is time-consuming, inefficient and difficult to scale across multiple cameras. The lack of automated incident detection, timely alerts and centralised evidence management can delay security and emergency responses.

There is a need for an affordable, intelligent and automated surveillance system that analyses video footage, identifies potential incidents and provides timely alerts to authorised personnel.

Proposed Solution

AI D CAM is an AI-powered intelligent surveillance system that integrates Artificial Intelligence, Computer Vision, IoT and Cloud Computing to transform traditional CCTV cameras into proactive monitoring systems.

The system is designed to process live video footage, detect and track objects, analyse movement patterns, identify potential incidents and generate automated alerts with supporting digital evidence.

Project Objectives

- Reduce dependency on continuous manual CCTV monitoring.
- Identify potential security and safety incidents.
- Enable timely incident alerts.
- Provide centralised monitoring and evidence management.
- Develop affordable and scalable surveillance hardware.
- Improve public safety through AI-assisted decision-making.

Core Detection Capabilities

1. Overspeed Detection

Estimates vehicle speed using object tracking, calibrated distance measurements and frame timestamps. Generates an alert when a vehicle exceeds the configured speed limit.

2. Restricted Area Detection

Uses Region of Interest (ROI) and virtual boundaries to identify people or vehicles entering predefined restricted areas.

3. Accident Detection

Analyses vehicle movement, proximity, sudden stoppage and changes across consecutive video frames to identify potential road accidents.

4. Theft Detection

Monitors designated objects and identifies unexpected object removal, generating alerts for security personnel to investigate.

5. Fight Detection

Uses proposed human pose estimation, motion analysis and action-recognition techniques to identify potential physical altercations.

System Architecture

Camera Input → OpenCV Frame Processing → YOLO11n Object Detection → Object Tracking → Event Analysis → Incident Alert → FastAPI Backend → Supabase Database → Monitoring Dashboard → Human Verification.

Hardware Components

- ESP32-CAM module.
- Standalone ESP32 microcontroller.
- Two servo motors.
- Pan-and-tilt camera mechanism.
- Regulated power supply.
- Wi-Fi communication.

The dual-servo mechanism enables horizontal and vertical camera movement, providing flexible surveillance coverage.

Technology Stack

- Artificial Intelligence: YOLO11n.
- Computer Vision: OpenCV.
- Programming Language: Python.
- Backend: FastAPI.
- Frontend: React.js and Tailwind CSS.
- Database: Supabase PostgreSQL.
- Authentication: Supabase Auth.
- Cloud Hosting: Render.
- Hardware: ESP32 and ESP32-CAM.
- Communication: HTTP, Wi-Fi and planned WebSocket integration.

Key Features

- Live camera monitoring.
- AI-powered object detection.
- Object tracking across consecutive frames.
- Five incident detection modules.
- Automated incident alerts.
- Digital evidence collection.
- Centralised incident history.
- Crime and case management.
- Secure user and device authentication.
- Human verification of AI-generated alerts.

Innovation and Uniqueness

Unlike conventional CCTV systems that primarily record footage, AI D CAM aims to analyse events and generate actionable incident alerts.

The project combines five detection capabilities, affordable IoT hardware, a movable camera mechanism, cloud infrastructure and centralised incident management within a single modular platform.

Problem Statement Alignment

Identified Problem| Proposed Solution
Continuous manual monitoring| AI-assisted video analysis
Overspeeding| Vehicle speed estimation
Restricted-area intrusion| Virtual boundary monitoring
Delayed accident identification| Temporal vehicle movement analysis
Potential theft| Object-removal detection
Physical altercations| Pose estimation and action recognition
Delayed incident reporting| Automated alerts
Fragmented evidence| Centralised digital evidence management
Expensive surveillance infrastructure| Affordable ESP32-based hardware
False-positive alerts| Human verification

Security and Privacy

- Secure user authentication.
- Device-token authentication.
- Protected API endpoints.
- Role-based access control.
- Private evidence storage.
- Database access policies.
- Human verification before incident confirmation.
- Responsible handling of surveillance data.

Real-World Applications

- Smart cities.
- Road safety and traffic management.
- Educational institutions.
- Shopping malls and retail stores.
- Industrial facilities.
- Residential communities.
- Parking areas.
- Public safety monitoring.

Expected Outcomes

- Reduced manual monitoring workload.
- Faster incident awareness.
- Improved security monitoring.
- Organised incident and evidence records.
- Improved operational efficiency.
- Affordable and scalable surveillance infrastructure.

Development Status

The backend infrastructure, cloud deployment, authentication and camera registration have been established. AI worker execution testing, additional detection modules, dashboard development and hardware integration require further implementation and validation.

The five detection capabilities represent the intended system scope. Individual modules must be tested before being reported as fully operational.

Future Scope

- Automatic camera tracking.
- Emergency response integration.
- Mobile application and push notifications.
- Multi-camera monitoring.
- Advanced traffic analytics.
- Edge AI processing.
- Large-scale smart-city integration.

Conclusion

AI D CAM aims to bridge the gap between traditional surveillance and intelligent incident detection by combining affordable hardware, artificial intelligence and cloud-based monitoring.

Traditional CCTV records what happened. AI D CAM aims to identify what is happening.

Detect. Analyse. Alert. Protect.
